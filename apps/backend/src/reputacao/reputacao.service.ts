import { PrismaClient } from '@prisma/client';
import { analisarSentimento } from './sentimento.service';
import { calcularMetricas } from './metricas.service';

// OE4: pesos do indice composto -- substituem a formula original do
// enunciado (score = 0.4*sentimento + 0.6*media_metricas, 4 metricas
// implicitas em pesos iguais) por pesos explicitos por metrica, decisao
// do usuario em 08/12/2026 (ver docs/oe4-parametros.md):
//   30% taxa de entrega, 20% indice de nao-cancelamento, 20% pontualidade
//   de despacho, 15% taxa de resposta, 15% media de sentimento.
const PESOS = {
  taxaEntrega: 0.3,
  indiceNaoCancelamento: 0.2,
  pontualidadeDespacho: 0.2,
  taxaResposta: 0.15,
  sentimento: 0.15,
} as const;

// Lazy singleton -- so criado quando calcularReputacao roda SEM receber
// um client de fora (uso standalone nos scripts de seed/analise). Quando
// chamado de dentro do NestJS (ReputacaoService injetavel, reputacao.module.ts),
// o PrismaService da propria app e passado explicitamente, evitando abrir
// um segundo pool de conexoes no mesmo processo.
let prismaStandalone: PrismaClient | null = null;
function obterPrismaStandalone(): PrismaClient {
  if (!prismaStandalone) {
    prismaStandalone = new PrismaClient();
  }
  return prismaStandalone;
}

/** OE4: calcula o indice composto de UM fornecedor e grava
 * `Fornecedor.reputationScore` + `Avaliacao.sentimentScore` (de cada
 * avaliacao do fornecedor). Roda como app_service numa transacao PROPRIA
 * (`SET LOCAL ROLE`), mesmo padrao de `CasamentoService.executar` e
 * `LotesService.fechar` -- precisa do GRANT/politica da migration
 * `20261208100000_app_service_grants_reputacao`. */
export async function calcularReputacao(
  fornecedorId: string,
  prismaExterno?: PrismaClient,
): Promise<void> {
  const prisma = prismaExterno ?? obterPrismaStandalone();

  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL ROLE app_service');

      const metricas = await calcularMetricas(tx, fornecedorId);

      const avaliacoes = await tx.avaliacao.findMany({
        where: { fornecedorId },
        select: { id: true, comment: true },
      });

      let somaSentimento = 0;
      for (const avaliacao of avaliacoes) {
        // Sem comentario (campo opcional) -- neutro, nao tem texto pra
        // analisar; nao e uma falha da API, por isso nao loga nada.
        const score = avaliacao.comment
          ? await analisarSentimento(avaliacao.comment)
          : 0.5;
        await tx.avaliacao.update({
          where: { id: avaliacao.id },
          data: { sentimentScore: score },
        });
        somaSentimento += score;
      }
      const mediaSentimento =
        avaliacoes.length > 0 ? somaSentimento / avaliacoes.length : 0.5;

      const score =
        PESOS.taxaEntrega * metricas.taxaEntrega +
        PESOS.indiceNaoCancelamento * metricas.indiceNaoCancelamento +
        PESOS.pontualidadeDespacho * metricas.pontualidadeDespacho +
        PESOS.taxaResposta * metricas.taxaResposta +
        PESOS.sentimento * mediaSentimento;

      await tx.fornecedor.update({
        where: { id: fornecedorId },
        data: { reputationScore: score },
      });
    },
    // Mesmo achado de latencia real contra o Supabase documentado em
    // RlsInterceptor (analisarSentimento por avaliacao + varias queries
    // sequenciais facilmente passam do default de 5s do Prisma sob a
    // latencia medida do pooler).
    { maxWait: 20_000, timeout: 60_000 },
  );
}
