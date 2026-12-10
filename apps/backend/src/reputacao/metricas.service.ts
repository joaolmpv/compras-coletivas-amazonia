import type { PrismaClient } from '@prisma/client';

export interface MetricasOperacionais {
  taxaEntrega: number;
  indiceNaoCancelamento: number;
  pontualidadeDespacho: number;
  taxaResposta: number;
}

// Fallback neutro quando o fornecedor ainda nao tem nenhum Lote --
// mesma convencao de analisarSentimento (0.5 = "sem informacao",
// nem penaliza nem favorece).
const SEM_DADOS = 0.5;

type ClientePrisma = Pick<PrismaClient, 'lote' | 'disponibilidadeFornecedor'>;

/** OE4: as 4 metricas operacionais, derivadas so de campos que realmente
 * existem no schema (Lote/DisponibilidadeFornecedor) -- ver
 * docs/oe4-parametros.md para a justificativa de cada formula e os 2
 * ajustes feitos em relacao ao enunciado original (StatusIntencaoCompra
 * nao tem ACEITA/RECUSADA; Lote nao tem updatedAt pra medir "em 48h"). */
export async function calcularMetricas(
  prisma: ClientePrisma,
  fornecedorId: string,
): Promise<MetricasOperacionais> {
  const lotes = await prisma.lote.findMany({
    where: { fornecedorId },
    select: {
      status: true,
      motivoCancelamento: true,
      createdAt: true,
      dispatchDate: true,
      produtoId: true,
      hubId: true,
    },
  });

  if (lotes.length === 0) {
    return {
      taxaEntrega: SEM_DADOS,
      indiceNaoCancelamento: SEM_DADOS,
      pontualidadeDespacho: SEM_DADOS,
      taxaResposta: SEM_DADOS,
    };
  }

  const total = lotes.length;

  // 1. Taxa de entrega: confiabilidade de conclusao (chegou a ENTREGUE
  // dentre todos os lotes que o fornecedor ja recebeu).
  const taxaEntrega = lotes.filter((l) => l.status === 'ENTREGUE').length / total;

  // 2. Indice de NAO cancelamento (maior = melhor, invertido do "indice
  // de cancelamento" do enunciado pra manter todas as 4 metricas na
  // mesma direcao): so conta cancelamento ATRIBUIVEL ao fornecedor
  // (FORNECEDOR_RECUSOU/FORNECEDOR_NAO_DESPACHOU) -- DEMANDA_INSUFICIENTE
  // e EXPIRACAO_SEM_CONFIRMACAO nao sao culpa dele.
  const cancelamentosAtribuidos = lotes.filter(
    (l) =>
      l.status === 'CANCELADO' &&
      (l.motivoCancelamento === 'FORNECEDOR_RECUSOU' || l.motivoCancelamento === 'FORNECEDOR_NAO_DESPACHOU'),
  ).length;
  const indiceNaoCancelamento = 1 - cancelamentosAtribuidos / total;

  // 3. Pontualidade de despacho: dentre os lotes que chegaram a ter
  // dispatchDate (DESPACHADO ou ENTREGUE), fracao cujo
  // (dispatchDate - createdAt) ficou dentro do prazoMaximoEsperaDias da
  // DisponibilidadeFornecedor vigente (mesmo produto+hub) no momento em
  // que o lote nasceu.
  const despachados = lotes.filter((l) => l.dispatchDate !== null);
  let pontualidadeDespacho = SEM_DADOS;
  if (despachados.length > 0) {
    let dentroDoPrazo = 0;
    for (const lote of despachados) {
      const disponibilidade = await prisma.disponibilidadeFornecedor.findFirst({
        where: {
          produtoId: lote.produtoId,
          fornecedorId,
          hubId: lote.hubId,
          vigenciaInicio: { lte: lote.createdAt },
          OR: [{ vigenciaFim: null }, { vigenciaFim: { gte: lote.createdAt } }],
        },
        select: { prazoMaximoEsperaDias: true },
        orderBy: { vigenciaInicio: 'desc' },
      });
      // Sem disponibilidade vigente encontrada (nao deveria acontecer em
      // operacao normal) -- nao penaliza o fornecedor por uma lacuna de
      // dados que nao e culpa dele.
      const prazoDias = disponibilidade?.prazoMaximoEsperaDias ?? Number.POSITIVE_INFINITY;
      const diasReais = (lote.dispatchDate!.getTime() - lote.createdAt.getTime()) / 86_400_000;
      if (diasReais <= prazoDias) dentroDoPrazo++;
    }
    pontualidadeDespacho = dentroDoPrazo / despachados.length;
  }

  // 4. Taxa de resposta: fracao dos lotes que o fornecedor ja respondeu
  // (saiu de CANDIDATO, confirmando ou recusando) -- substitui "taxa de
  // resposta a intencoes" (StatusIntencaoCompra nao tem ACEITA/RECUSADA
  // no schema real) pelo equivalente que de fato existe: resposta ao
  // Lote CANDIDATO. Sem corte de 48h -- Lote nao tem coluna updatedAt
  // pra medir quando a resposta aconteceu.
  const respondidos = lotes.filter((l) => l.status !== 'CANDIDATO').length;
  const taxaResposta = respondidos / total;

  return { taxaEntrega, indiceNaoCancelamento, pontualidadeDespacho, taxaResposta };
}
