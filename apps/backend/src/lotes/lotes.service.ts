import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Prisma, type StatusLote } from '@prisma/client';
import { DbContextService } from '../common/db-context.service';
import { AppException } from '../common/app-exception';
import { paginar, skipTake, type Paginado } from '../common/pagination';
import type { ListarLotesQuery } from './dto/lote.dto';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { EventosLoteService } from '../eventos/eventos-lote.service';

@Injectable()
export class LotesService {
  constructor(
    @Inject(DbContextService) private readonly dbContext: DbContextService,
    @Inject(AuditoriaService) private readonly auditoria: AuditoriaService,
    @Inject(EventosLoteService) private readonly eventos: EventosLoteService,
  ) {}

  /** Sem filtro de fornecedorId no WHERE -- a politica lote_select_fornecedor
   * (RLS) ja restringe o findMany aos lotes do proprio fornecedor; o WHERE
   * aqui so carrega o filtro de NEGOCIO (status), nao o de identidade. */
  async listar(query: ListarLotesQuery): Promise<Paginado<unknown>> {
    const tx = this.dbContext.getTx();
    const where = query.status ? { status: query.status } : {};
    const { skip, take } = skipTake(query);
    const [items, total] = await Promise.all([
      tx.lote.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      tx.lote.count({ where }),
    ]);
    return paginar(items, total, query);
  }

  async buscarPorId(id: string) {
    const tx = this.dbContext.getTx();
    const lote = await tx.lote.findUnique({ where: { id } });
    if (!lote) {
      throw new AppException('RECURSO_NAO_ENCONTRADO', 'lote nao encontrado', HttpStatus.NOT_FOUND);
    }
    return lote;
  }

  /** CANDIDATO -> ABERTO. O WHERE e so `{ id }` -- quem restringe a propria
   * linha e lote_update_fornecedor (RLS). O trigger fn_lote_valida_transicao
   * (Postgres) so valida quando o STATUS muda de verdade (OLD != NEW) --
   * re-confirmar um lote JA ABERTO seta status: 'ABERTO' sobre um status
   * que ja e 'ABERTO' (OLD = NEW), e o trigger deixa passar por nao ser
   * uma mudanca de estado. Por isso a checagem de precondicao aqui, ANTES
   * do UPDATE -- achado real pelo proprio teste e2e. */
  async confirmar(id: string, atorId: string) {
    await this.exigirStatus(id, 'CANDIDATO');
    const tx = this.dbContext.getTx();
    try {
      const atualizado = await tx.lote.update({ where: { id }, data: { status: 'ABERTO' } });
      // E6 -- auditoria exige EXECUTE em fn_registrar_auditoria, que so
      // app_service/app_auth tem (nunca app_fornecedor) -- troca de role
      // SO pra esta chamada, DENTRO da mesma transacao (SET LOCAL, nunca
      // vaza pro resto da conexao), depois do UPDATE ja ter rodado sob RLS
      // normal de app_fornecedor.
      await tx.$executeRawUnsafe('SET LOCAL ROLE app_service');
      await this.auditoria.registrar(tx, {
        entidade: 'Lote',
        entidadeId: id,
        acao: 'CONFIRMAR',
        atorId,
        dadosDepois: { status: atualizado.status },
      });
      // E7 (SSE) -- o MOMENTO da descoberta pro comprador: CANDIDATO so
      // notificava o fornecedor (CasamentoService.executar); aqui o lote
      // vira ABERTO de verdade, e os compradores cujas intencoes casaram
      // pra ele (IntencaoCompra.loteId, ainda sem nenhum PedidoLote) sao
      // quem precisa saber que já pode aderir -- lacuna registrada em
      // CLAUDE.md secao 10 ("comprador nao e avisado hoje").
      const compradorIds = await this.compradoresComIntencaoNoLote(tx, id);
      this.emitirEvento({ loteId: id, status: atualizado.status, compradorIds, fornecedorId: atualizado.fornecedorId });
      return atualizado;
    } catch (err) {
      throw this.mapErro(err);
    }
  }

  /** CANDIDATO -> CANCELADO (FORNECEDOR_RECUSOU). Mesma logica de confirmar. */
  async recusar(id: string, atorId: string) {
    await this.exigirStatus(id, 'CANDIDATO');
    const tx = this.dbContext.getTx();
    try {
      const atualizado = await tx.lote.update({
        where: { id },
        data: { status: 'CANCELADO', motivoCancelamento: 'FORNECEDOR_RECUSOU' },
      });
      await tx.$executeRawUnsafe('SET LOCAL ROLE app_service');
      await this.auditoria.registrar(tx, {
        entidade: 'Lote',
        entidadeId: id,
        acao: 'RECUSAR',
        atorId,
        dadosDepois: { status: atualizado.status, motivoCancelamento: atualizado.motivoCancelamento },
      });
      const compradorIds = await this.compradoresComIntencaoNoLote(tx, id);
      this.emitirEvento({
        loteId: id,
        status: atualizado.status,
        motivoCancelamento: atualizado.motivoCancelamento,
        compradorIds,
        fornecedorId: atualizado.fornecedorId,
      });
      return atualizado;
    } catch (err) {
      throw this.mapErro(err);
    }
  }

  /** ABERTO -> FECHADO (F3: desbloqueia avaliacao, ver migration
   * 20261204120000). A checagem de precondicao (exigirStatus) usa a
   * transacao da REQUISICAO (app_fornecedor, via RLS) -- so confirma que
   * quem pediu e o dono do lote. A mutacao de verdade roda numa transacao
   * PROPRIA com SET LOCAL ROLE app_service (mesmo padrao de
   * CasamentoService.executar), porque calcular totalCost/costShare e
   * criar Pagamento exige privilegio que app_fornecedor nao tem e nao
   * devia ter (seria o fornecedor se auto-atribuindo o proprio custo).
   *
   * Achado real (docs/e4-concorrencia.md, caso B) + fix: o SELECT de
   * pedidosLote abaixo era a UNICA leitura do estado -- sem travar nada
   * antes dela, uma adesao concorrente (AdesaoService.aderir) podia
   * commitar um PedidoLote novo ENTRE essa leitura e o UPDATE de status,
   * ficando pra sempre fora do totalCost/costShare calculados aqui (sem
   * erro nenhum pro comprador, que recebia 201 normalmente). Mesma trava
   * advisory por loteId de aderir() -- quem pegar primeiro, o outro so
   * segue depois do commit/rollback de quem pegou primeiro, entao o
   * SELECT abaixo sempre reflete TODO PedidoLote que foi aceito antes
   * deste fechamento.
   *
   * Achado real (PARTE 3, seed de demonstracao contra o Supabase):
   * abrir uma transacao PROPRIA aqui (this.prisma.$transaction) deadlockava
   * sob DATABASE_URL com connection_limit=1 -- a transacao por-requisicao
   * do RlsInterceptor ja segura a unica conexao do pool, e esta abria uma
   * SEGUNDA. Fix: reusa a transacao da requisicao (this.dbContext.getTx()),
   * trocando de role nela -- mesmo padrao de confirmar/recusar. O advisory
   * lock passa a ser liberado so no commit da transacao da requisicao
   * (nao mais no fim deste metodo), o que e so MAIS conservador, nunca
   * menos seguro. */
  async fechar(id: string, atorId: string) {
    await this.exigirStatus(id, 'ABERTO');
    const tx = this.dbContext.getTx();
    await tx.$executeRawUnsafe('SET LOCAL ROLE app_service');
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))`;

    const lote = await tx.lote.findUniqueOrThrow({
      where: { id },
      include: { hub: true, produto: true, pedidosLote: true },
    });

    const totalVolumeM3 = lote.pedidosLote.reduce(
      (acc, p) => acc + p.quantidade * lote.produto.volumePorUnidadeM3,
      0,
    );
    const totalCost = lote.hub.fixedDispatchCost + lote.hub.variableCostPerM3 * totalVolumeM3;

    let atualizado;
    let compradorIds: string[] = [];
    try {
      atualizado = await tx.lote.update({ where: { id }, data: { status: 'FECHADO', totalCost } });

      for (const pedido of lote.pedidosLote) {
        const volumeM3 = pedido.quantidade * lote.produto.volumePorUnidadeM3;
        const costShare = totalVolumeM3 > 0 ? (volumeM3 / totalVolumeM3) * totalCost : 0;
        await tx.pedidoLote.update({ where: { id: pedido.id }, data: { costShare } });
        await tx.pagamento.create({
          data: { pedidoLoteId: pedido.id, status: 'RETIDO', valor: costShare },
        });
      }

      await this.auditoria.registrar(tx, {
        entidade: 'Lote',
        entidadeId: id,
        acao: 'FECHAR',
        atorId,
        dadosDepois: { status: atualizado.status, totalCost: atualizado.totalCost },
      });

      compradorIds = [...new Set(lote.pedidosLote.map((p) => p.compradorId))];
    } catch (err) {
      throw this.mapErro(err);
    }

    // E7 (SSE) -- os participantes de verdade (PedidoLote), nao mais as
    // intencoes (a partir de ABERTO, quem conta e quem aderiu).
    this.emitirEvento({ loteId: id, status: atualizado.status, compradorIds, fornecedorId: atualizado.fornecedorId });
    return atualizado;
  }

  /** FECHADO -> DESPACHADO. Sem efeito em Pagamento/Repasse -- so marca
   * quando o despacho aconteceu (simulado). Reusa a transacao da
   * requisicao (ver nota em fechar() pro bug de deadlock que isso evita). */
  async despachar(id: string, atorId: string) {
    await this.exigirStatus(id, 'FECHADO');
    const tx = this.dbContext.getTx();
    await tx.$executeRawUnsafe('SET LOCAL ROLE app_service');

    let atualizado;
    let compradorIds: string[] = [];
    try {
      atualizado = await tx.lote.update({
        where: { id },
        data: { status: 'DESPACHADO', dispatchDate: new Date() },
      });
      await this.auditoria.registrar(tx, {
        entidade: 'Lote',
        entidadeId: id,
        acao: 'DESPACHAR',
        atorId,
        dadosDepois: { status: atualizado.status, dispatchDate: atualizado.dispatchDate },
      });
      compradorIds = await this.compradoresParticipantes(tx, id);
    } catch (err) {
      throw this.mapErro(err);
    }

    this.emitirEvento({ loteId: id, status: atualizado.status, compradorIds, fornecedorId: atualizado.fornecedorId });
    return atualizado;
  }

  /** DESPACHADO -> ENTREGUE (confirmacao simulada, sem logistica real) --
   * libera os Pagamento RETIDO deste lote e cria o Repasse agregado pro
   * fornecedor (D-B/design-backend.md 5.2: Repasse nasce quando o Lote
   * entra ENTREGUE). E o que desbloqueia POST /avaliacoes de verdade
   * (fn_avaliacao_requer_entregue exige Lote ENTREGUE). Reusa a transacao
   * da requisicao (ver nota em fechar() pro bug de deadlock que isso
   * evita). */
  async entregar(id: string, atorId: string) {
    await this.exigirStatus(id, 'DESPACHADO');
    const tx = this.dbContext.getTx();
    await tx.$executeRawUnsafe('SET LOCAL ROLE app_service');

    let lote;
    let compradorIds: string[] = [];
    try {
      lote = await tx.lote.update({ where: { id }, data: { status: 'ENTREGUE' } });

      const pedidos = await tx.pedidoLote.findMany({ where: { loteId: id } });
      const pedidoIds = pedidos.map((p) => p.id);
      await tx.pagamento.updateMany({
        where: { pedidoLoteId: { in: pedidoIds }, status: 'RETIDO' },
        data: { status: 'LIBERADO' },
      });

      const pagamentos = await tx.pagamento.findMany({ where: { pedidoLoteId: { in: pedidoIds } } });
      const valorTotal = pagamentos.reduce((acc, p) => acc + p.valor, 0);
      const repasse = await tx.repasse.create({
        data: { loteId: id, fornecedorId: lote.fornecedorId, valorTotal, status: 'AGUARDANDO' },
      });

      await this.auditoria.registrar(tx, {
        entidade: 'Lote',
        entidadeId: id,
        acao: 'ENTREGAR',
        atorId,
        dadosDepois: { status: lote.status, repasseId: repasse.id, valorTotal: repasse.valorTotal },
      });

      compradorIds = [...new Set(pedidos.map((p) => p.compradorId))];
    } catch (err) {
      throw this.mapErro(err);
    }

    this.emitirEvento({ loteId: id, status: lote.status, compradorIds, fornecedorId: lote.fornecedorId });
    return lote;
  }

  /** FECHADO -> CANCELADO (FORNECEDOR_NAO_DESPACHOU) -- fornecedor fechou
   * o lote (escrow ja criado) mas nao despachou de fato. Reembolsa os
   * Pagamento RETIDO. E o outro caminho que libera avaliacao (so este
   * motivo especifico, ver enum MotivoCancelamento). Reusa a transacao
   * da requisicao (ver nota em fechar() pro bug de deadlock que isso
   * evita). */
  async marcarNaoDespachado(id: string, atorId: string) {
    await this.exigirStatus(id, 'FECHADO');
    const tx = this.dbContext.getTx();
    await tx.$executeRawUnsafe('SET LOCAL ROLE app_service');

    let lote;
    let compradorIds: string[] = [];
    try {
      lote = await tx.lote.update({
        where: { id },
        data: { status: 'CANCELADO', motivoCancelamento: 'FORNECEDOR_NAO_DESPACHOU' },
      });

      const pedidos = await tx.pedidoLote.findMany({ where: { loteId: id } });
      await tx.pagamento.updateMany({
        where: { pedidoLoteId: { in: pedidos.map((p) => p.id) }, status: 'RETIDO' },
        data: { status: 'REEMBOLSADO' },
      });

      await this.auditoria.registrar(tx, {
        entidade: 'Lote',
        entidadeId: id,
        acao: 'MARCAR_NAO_DESPACHADO',
        atorId,
        dadosDepois: { status: lote.status, motivoCancelamento: lote.motivoCancelamento },
      });

      compradorIds = [...new Set(pedidos.map((p) => p.compradorId))];
    } catch (err) {
      throw this.mapErro(err);
    }

    this.emitirEvento({
      loteId: id,
      status: lote.status,
      motivoCancelamento: lote.motivoCancelamento,
      compradorIds,
      fornecedorId: lote.fornecedorId,
    });
    return lote;
  }

  /** repasse_select_fornecedor (RLS) ja restringe ao proprio fornecedorId
   * -- findUnique devolve null tanto pra Repasse de outro fornecedor
   * quanto pra "ainda nao existe" (sem fluxo de criacao nesta etapa, ver
   * CLAUDE.md secao 10) -- os dois casos viram RECURSO_NAO_ENCONTRADO. */
  async meuRepasse(loteId: string) {
    const tx = this.dbContext.getTx();
    const repasse = await tx.repasse.findUnique({ where: { loteId } });
    if (!repasse) {
      throw new AppException(
        'RECURSO_NAO_ENCONTRADO',
        'repasse nao encontrado para este lote',
        HttpStatus.NOT_FOUND,
      );
    }
    return repasse;
  }

  /** buscarPorId ja usa a RLS (lote_select_fornecedor) pra so achar o
   * proprio lote -- reusar aqui garante RECURSO_NAO_ENCONTRADO (nao
   * TRANSICAO_INVALIDA) pra lote de outro fornecedor ou id inexistente,
   * exatamente como o resto do projeto trata "RLS escondeu a linha".
   * Generalizado de exigirCandidato (so CANDIDATO) pra aceitar qualquer
   * status esperado -- mesma checagem de precondicao, reaproveitada por
   * fechar/despachar/entregar/marcarNaoDespachado (F3). */
  private async exigirStatus(id: string, statusEsperado: StatusLote): Promise<void> {
    const lote = await this.buscarPorId(id);
    if (lote.status !== statusEsperado) {
      throw new AppException(
        'TRANSICAO_INVALIDA',
        `transicao de status do lote nao e permitida nesse estado (esperado: ${statusEsperado}, atual: ${lote.status})`,
        HttpStatus.CONFLICT,
      );
    }
  }

  /** E7 (SSE) -- compradores cujas IntencaoCompra casaram pra este lote
   * (loteId setado por CasamentoService.criarLoteCandidato junto com
   * CASADA), usado no momento CANDIDATO->ABERTO/CANCELADO: ainda nao
   * existe PedidoLote nenhum, so essa e a forma de saber quem avisar. */
  private async compradoresComIntencaoNoLote(tx: Prisma.TransactionClient, loteId: string): Promise<string[]> {
    const linhas = await tx.intencaoCompra.findMany({
      where: { loteId },
      select: { compradorId: true },
      distinct: ['compradorId'],
    });
    return linhas.map((l) => l.compradorId);
  }

  /** E7 (SSE) -- participantes de verdade (PedidoLote), usado em eventos
   * pos-ABERTO (despachar/entregar/marcarNaoDespachado) -- a partir
   * desse ponto quem aderiu e quem importa, nao mais quem so tinha
   * intencao. */
  private async compradoresParticipantes(tx: Prisma.TransactionClient, loteId: string): Promise<string[]> {
    const linhas = await tx.pedidoLote.findMany({
      where: { loteId },
      select: { compradorId: true },
      distinct: ['compradorId'],
    });
    return linhas.map((l) => l.compradorId);
  }

  private emitirEvento(params: {
    loteId: string;
    status: StatusLote;
    motivoCancelamento?: string | null;
    compradorIds: string[];
    fornecedorId: string;
  }): void {
    this.eventos.emitir({ ...params, timestamp: new Date().toISOString() });
  }

  private mapErro(err: unknown): AppException {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
      return new AppException('RECURSO_NAO_ENCONTRADO', 'lote nao encontrado', HttpStatus.NOT_FOUND);
    }
    // Trigger fn_lote_valida_transicao (migration 20261126130611) faz
    // RAISE EXCEPTION generico (sem SQLSTATE proprio) quando a transicao
    // nao e permitida -- Prisma embrulha isso como PrismaClientUnknownRequestError,
    // nao um P-code conhecido (mesma situacao do CHECK de
    // DisponibilidadeFornecedor, ver disponibilidades.service.ts).
    if (
      err instanceof Prisma.PrismaClientUnknownRequestError &&
      err.message.includes('transicao de status invalida')
    ) {
      return new AppException(
        'TRANSICAO_INVALIDA',
        'transicao de status do lote nao e permitida nesse estado',
        HttpStatus.CONFLICT,
      );
    }
    throw err;
  }
}
