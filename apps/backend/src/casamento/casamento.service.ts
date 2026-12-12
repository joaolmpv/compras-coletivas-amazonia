import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { CategoriaProduto, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { EventosLoteService } from '../eventos/eventos-lote.service';
import {
  PERECIVEL_JANELA_DIAS,
  ALTO_VALOR_FATOR_QUANTIDADE_MINIMA,
  REPUTACAO_PREFERENCIAL_MINIMA,
} from './casamento.constants';

type Candidato = {
  produtoId: string;
  fornecedorId: string;
  hubId: string;
  categoria: CategoriaProduto;
  intencaoIds: string[];
  somaQuantidade: number;
  quantidadeMinimaEfetiva: number;
  volumeM3: number;
  reputationScore: number | null;
};

export type ResultadoCasamento = {
  lotesCriados: string[];
  descartadosPorCapacidade: number;
};

/** D-B: cruza IntencaoCompra ATIVA x DisponibilidadeFornecedor vigente e
 * cria Lote CANDIDATO quando viavel.
 *
 * Achado real (PARTE 3, seed de demonstração contra o Supabase de
 * verdade): `executar()` abria SEMPRE uma transação PRÓPRIA
 * (`this.prisma.$transaction(...)`), mesmo quando chamado de dentro de
 * uma requisição HTTP que já está dentro da transação por-requisição do
 * `RlsInterceptor` -- com `DATABASE_URL` usando `connection_limit=1`
 * (pooler-safe, decisão do D1), a transação OUTER already segura a
 * única conexão do pool, e a transação INNER nunca consegue uma segunda
 * -- deadlock, resolvido só pelo timeout do Prisma ("Unable to start a
 * transaction in the given time"). Reproduzido de verdade chamando
 * `POST /admin/casamento/executar` contra o Supabase.
 *
 * Fix: `executar(txExterno?)` -- quando chamado de dentro de uma
 * requisição (`CasamentoController` passa `dbContext.getTx()`), REUSA
 * essa mesma transação (troca de role nela, mesmo padrão já usado em
 * `LotesService.confirmar`/`recusar`) em vez de abrir uma nova. Só abre
 * transação própria quando não há nenhuma pra reusar -- o caso do
 * `@Cron`, que roda sem requisição HTTP nenhuma (daí o nome continuar
 * "transação PRÓPRIA" nesse caminho, mesmo padrão de
 * `AuthService.revogarFamiliaIndependente`, que PRECISA continuar
 * independente -- não é o mesmo bug, ver docs/estado-final.md). */
@Injectable()
export class CasamentoService {
  private readonly logger = new Logger(CasamentoService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditoriaService) private readonly auditoria: AuditoriaService,
    @Inject(EventosLoteService) private readonly eventos: EventosLoteService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async executarAgendado(): Promise<void> {
    const resultado = await this.executar();
    this.logger.log(
      `job de casamento: ${resultado.lotesCriados.length} lote(s) criado(s), ` +
        `${resultado.descartadosPorCapacidade} candidato(s) descartado(s) por capacidade`,
    );
  }

  async executar(txExterno?: Prisma.TransactionClient): Promise<ResultadoCasamento> {
    const criados: Array<{ loteId: string; fornecedorId: string }> = [];

    const rodar = async (tx: Prisma.TransactionClient) => {
      await tx.$executeRawUnsafe('SET LOCAL ROLE app_service');

      const candidatos = await this.montarCandidatos(tx);
      const { aceitos, descartados } = await this.selecionarPorCapacidade(tx, candidatos);

      const lotesCriados: string[] = [];
      for (const candidato of aceitos) {
        const loteId = await this.criarLoteCandidato(tx, candidato);
        lotesCriados.push(loteId);
        criados.push({ loteId, fornecedorId: candidato.fornecedorId });
      }

      return { lotesCriados, descartadosPorCapacidade: descartados.length };
    };

    const resultado = txExterno ? await rodar(txExterno) : await this.prisma.$transaction(rodar);

    // E7 (SSE) -- so depois do commit da transacao (await acima ja
    // resolveu). Fornecedor e quem precisa saber: ha um CANDIDATO novo
    // esperando confirmacao -- comprador ainda nao (so no momento em que
    // vira ABERTO, LotesService.confirmar -- ver nota la).
    for (const { loteId, fornecedorId } of criados) {
      this.eventos.emitir({
        loteId,
        status: 'CANDIDATO',
        compradorIds: [],
        fornecedorId,
        timestamp: new Date().toISOString(),
      });
    }

    return resultado;
  }

  /** Filtro obrigatorio: mesmo produtoId x mesmo hubId (via
   * DisponibilidadeFornecedor.vigenciaFim IS NULL) x IntencaoCompra ATIVA.
   * Regras por categoria (Produto.categoria): PERECIVEL so soma intencoes
   * recentes; ALTO_VALOR exige o dobro da quantidadeMinima declarada. */
  private async montarCandidatos(tx: Prisma.TransactionClient): Promise<Candidato[]> {
    const disponibilidades = await tx.disponibilidadeFornecedor.findMany({
      where: { vigenciaFim: null },
      include: { produto: true, fornecedor: true },
    });

    const janelaPerecivel = new Date(Date.now() - PERECIVEL_JANELA_DIAS * 86_400_000);
    const candidatos: Candidato[] = [];

    for (const disp of disponibilidades) {
      const intencoesElegiveis = await tx.intencaoCompra.findMany({
        where: {
          produtoId: disp.produtoId,
          hubId: disp.hubId,
          status: 'ATIVA',
          ...(disp.produto.categoria === 'PERECIVEL' ? { createdAt: { gte: janelaPerecivel } } : {}),
        },
      });

      if (intencoesElegiveis.length === 0) {
        continue;
      }

      const somaQuantidade = intencoesElegiveis.reduce((acc, i) => acc + i.quantidade, 0);
      const fatorMinima = disp.produto.categoria === 'ALTO_VALOR' ? ALTO_VALOR_FATOR_QUANTIDADE_MINIMA : 1;
      const quantidadeMinimaEfetiva = disp.quantidadeMinima * fatorMinima;

      if (somaQuantidade < quantidadeMinimaEfetiva) {
        continue;
      }

      candidatos.push({
        produtoId: disp.produtoId,
        fornecedorId: disp.fornecedorId,
        hubId: disp.hubId,
        categoria: disp.produto.categoria,
        intencaoIds: intencoesElegiveis.map((i) => i.id),
        somaQuantidade,
        quantidadeMinimaEfetiva,
        volumeM3: somaQuantidade * disp.produto.volumePorUnidadeM3,
        reputationScore: disp.fornecedor.reputationScore,
      });
    }

    return candidatos;
  }

  /** Capacidade e por HubLogistico.capacityM3 -- candidatos do MESMO hub
   * disputam o mesmo espaco. Aceita em ordem de prioridade (ver
   * ordenarPorPrioridade) enquanto couber; o resto fica descartado nesta
   * rodada (a IntencaoCompra continua ATIVA, tentada de novo na proxima). */
  private async selecionarPorCapacidade(
    tx: Prisma.TransactionClient,
    candidatos: Candidato[],
  ): Promise<{ aceitos: Candidato[]; descartados: Candidato[] }> {
    if (candidatos.length === 0) {
      return { aceitos: [], descartados: [] };
    }

    const hubIds = [...new Set(candidatos.map((c) => c.hubId))];
    const hubs = await tx.hubLogistico.findMany({ where: { id: { in: hubIds } } });
    const capacidadePorHub = new Map(hubs.map((h) => [h.id, h.capacityM3]));

    const porHub = new Map<string, Candidato[]>();
    for (const candidato of candidatos) {
      const lista = porHub.get(candidato.hubId) ?? [];
      lista.push(candidato);
      porHub.set(candidato.hubId, lista);
    }

    const aceitos: Candidato[] = [];
    const descartados: Candidato[] = [];

    for (const [hubId, lista] of porHub) {
      const capacidade = capacidadePorHub.get(hubId) ?? 0;
      let usado = 0;
      for (const candidato of this.ordenarPorPrioridade(lista)) {
        if (usado + candidato.volumeM3 <= capacidade) {
          aceitos.push(candidato);
          usado += candidato.volumeM3;
        } else {
          descartados.push(candidato);
        }
      }
    }

    return { aceitos, descartados };
  }

  /** Criterio de desempate quando ha disputa pela capacidade do hub: (a)
   * fornecedor com reputacao >= REPUTACAO_PREFERENCIAL_MINIMA entra antes
   * (reputationScore null conta como abaixo do limiar -- OE4 ainda nao
   * calculou nada); (b) dentro do mesmo "grupo", reputacao mais alta
   * ainda ganha; (c) por fim, quem fica mais perto (por cima) da
   * quantidadeMinima efetiva, pra nao desperdicar capacidade. */
  private ordenarPorPrioridade(lista: Candidato[]): Candidato[] {
    const acimaDoLimiar = (c: Candidato) => (c.reputationScore ?? -Infinity) >= REPUTACAO_PREFERENCIAL_MINIMA;
    const desperdicio = (c: Candidato) => c.somaQuantidade - c.quantidadeMinimaEfetiva;

    return [...lista].sort((a, b) => {
      const prefA = acimaDoLimiar(a) ? 1 : 0;
      const prefB = acimaDoLimiar(b) ? 1 : 0;
      if (prefA !== prefB) return prefB - prefA;

      const repA = a.reputationScore ?? -Infinity;
      const repB = b.reputationScore ?? -Infinity;
      if (repA !== repB) return repB - repA;

      return desperdicio(a) - desperdicio(b);
    });
  }

  /** SENSIVEL: documentacaoSimulada=true + DocumentoSimulado ficticio na
   * MESMA transacao -- o trigger fn_lote_sensivel_requer_documentacao
   * (BEFORE INSERT) exige isso pro lote nascer CANDIDATO. IntencaoCompra
   * casadas viram CASADA -- nao entram em nenhuma rodada futura. */
  private async criarLoteCandidato(tx: Prisma.TransactionClient, candidato: Candidato): Promise<string> {
    const sensivel = candidato.categoria === 'SENSIVEL';

    const lote = await tx.lote.create({
      data: {
        produtoId: candidato.produtoId,
        fornecedorId: candidato.fornecedorId,
        hubId: candidato.hubId,
        status: 'CANDIDATO',
        totalQuantidade: candidato.somaQuantidade,
        documentacaoSimulada: sensivel,
      },
    });

    if (sensivel) {
      await tx.documentoSimulado.create({
        data: {
          loteId: lote.id,
          conteudo: `Documento simulado -- lote ${lote.id} (categoria SENSIVEL, gerado automaticamente pelo job de casamento)`,
        },
      });
    }

    await tx.intencaoCompra.updateMany({
      where: { id: { in: candidato.intencaoIds } },
      // E7 (SSE): loteId junto com CASADA -- sem isso, no momento em que
      // este lote vira ABERTO (LotesService.confirmar) nao ha como saber
      // quais compradores notificar (ainda nao existe PedidoLote).
      data: { status: 'CASADA', loteId: lote.id },
    });

    // E6 -- atorId null (job automatico, ver design-backend.md secao 6):
    // criado tanto via @Cron quanto via disparo manual do admin, nunca via
    // uma identidade de usuario especifica.
    await this.auditoria.registrar(tx, {
      entidade: 'Lote',
      entidadeId: lote.id,
      acao: 'CRIAR',
      atorId: null,
      dadosDepois: {
        status: lote.status,
        fornecedorId: lote.fornecedorId,
        produtoId: lote.produtoId,
        hubId: lote.hubId,
        totalQuantidade: lote.totalQuantidade,
      },
    });

    return lote.id;
  }
}
