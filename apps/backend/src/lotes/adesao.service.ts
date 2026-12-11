import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DbContextService } from '../common/db-context.service';
import { AppException } from '../common/app-exception';
import { paginar, skipTake, type Paginado, type PaginacaoQuery } from '../common/pagination';
import type { AderirLoteDto } from './dto/pedido-lote.dto';
import { AuditoriaService } from '../auditoria/auditoria.service';

type LinhaBreakdown = {
  comprador_id: string | null;
  quantidade: number;
  volume_m3: number;
  cost_share: number | null;
};

type LinhaPagamento = {
  id: string;
  status: string;
  valor: number;
  gatewayRef: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/** Adesao do comprador (PedidoLote) e leitura do proprio rateio
 * (fn_breakdown_lote) -- E4 passo 4.5. Controller separado de
 * LotesController (fornecedor) porque @DbRoleMeta e fixo por rota: esta
 * aqui sempre roda como app_comprador. */
@Injectable()
export class AdesaoService {
  constructor(
    @Inject(DbContextService) private readonly dbContext: DbContextService,
    @Inject(AuditoriaService) private readonly auditoria: AuditoriaService,
  ) {}

  /** O WHERE do UPDATE/CREATE nao restringe por identidade -- quem faz
   * isso e a RLS (lote_select_authenticated pro SELECT abaixo,
   * pedidolote_own_insert pro CREATE). A checagem de "lote ABERTO" aqui,
   * ANTES do INSERT, da um 409 limpo no caminho comum -- o trigger
   * fn_pedidolote_requer_lote_aberto (migration 20261126150000) e a
   * defesa estrutural pra corrida (lote mudou de estado entre o SELECT e
   * o INSERT), mapeada pro mesmo codigo em mapErro.
   *
   * Achado real (docs/e4-concorrencia.md, caso B): o trigger acima NAO
   * bastava contra a corrida com LotesService.fechar -- fechar() le
   * pedidosLote 1x no inicio da PROPRIA transacao; sob READ COMMITTED,
   * uma adesao concorrente podia passar pelo trigger (via ainda status
   * ABERTO, porque o commit do fechar ainda nao tinha acontecido) e
   * criar um PedidoLote que o snapshot de fechar() nunca via -- aceito
   * (201) mas sem costShare/Pagamento pra sempre. Fix: pg_advisory_xact_lock
   * por loteId (mesmo padrao de fn_registrar_auditoria/E6, sem GRANT
   * especial -- PUBLIC tem EXECUTE nessas funcoes por padrao) ANTES de
   * ler o status, serializando aderir() e fechar() no MESMO lote: quem
   * pegar a trava primeiro, o outro so le o status/snapshot depois do
   * commit/rollback de quem pegou primeiro -- nunca mais um 201 fora do
   * rateio. */
  async aderir(compradorId: string, loteId: string, dto: AderirLoteDto, atorId: string) {
    const tx = this.dbContext.getTx();
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${loteId}))`;
    const lote = await tx.lote.findUnique({ where: { id: loteId } });
    if (!lote) {
      throw new AppException('RECURSO_NAO_ENCONTRADO', 'lote nao encontrado', HttpStatus.NOT_FOUND);
    }
    if (lote.status !== 'ABERTO') {
      throw new AppException(
        'LOTE_JA_FECHADO',
        'adesao so e permitida em lote ABERTO',
        HttpStatus.CONFLICT,
      );
    }
    try {
      const pedido = await tx.pedidoLote.create({ data: { loteId, compradorId, quantidade: dto.quantidade } });
      // E6 -- mesma ressalva de LotesService.confirmar: app_comprador nao
      // tem (e nao deveria ter) EXECUTE em fn_registrar_auditoria -- troca
      // de role SO pra esta chamada, dentro da MESMA transacao, depois do
      // INSERT ja ter rodado sob a RLS normal de app_comprador.
      await tx.$executeRawUnsafe('SET LOCAL ROLE app_service');
      await this.auditoria.registrar(tx, {
        entidade: 'PedidoLote',
        entidadeId: pedido.id,
        acao: 'CRIAR',
        atorId,
        dadosDepois: { loteId, compradorId, quantidade: pedido.quantidade },
      });
      return pedido;
    } catch (err) {
      throw this.mapErro(err);
    }
  }

  /** fn_breakdown_lote (SECURITY DEFINER) e fail-closed: devolve 0 linhas
   * se o comprador da sessao nao participa deste lote (ou o lote nao
   * existe) -- tratado aqui como RECURSO_NAO_ENCONTRADO, mesmo padrao do
   * resto do projeto pra RLS escondendo uma linha (design-backend.md
   * secao 2.4). A propria linha vem com comprador_id = o id de quem
   * chamou; as demais vem com comprador_id = NULL (anonimizadas). */
  async breakdown(compradorId: string, loteId: string) {
    const tx = this.dbContext.getTx();
    const linhas = await tx.$queryRaw<LinhaBreakdown[]>`
      SELECT * FROM fn_breakdown_lote(${loteId})
    `;
    if (linhas.length === 0) {
      throw new AppException(
        'RECURSO_NAO_ENCONTRADO',
        'lote nao encontrado ou comprador nao participa deste lote',
        HttpStatus.NOT_FOUND,
      );
    }

    // So pra expor status/totalCost na resposta (OE3: comprador reproduz
    // a conta com o total visivel) -- ja visivel via lote_select_authenticated,
    // nao e um segundo ponto de fail-closed (fn_breakdown_lote acima ja
    // garantiu que o comprador participa).
    const lote = await tx.lote.findUnique({ where: { id: loteId }, select: { status: true, totalCost: true } });

    const minha = linhas.find((l) => l.comprador_id === compradorId) ?? null;
    const outras = linhas.filter((l) => l.comprador_id === null);

    return {
      loteId,
      status: lote?.status ?? null,
      totalCost: lote?.totalCost ?? null,
      minhaLinha: minha
        ? { quantidade: minha.quantidade, volumeM3: minha.volume_m3, costShare: minha.cost_share }
        : null,
      outrosParticipantes: outras.map((l) => ({
        quantidade: l.quantidade,
        volumeM3: l.volume_m3,
        costShare: l.cost_share,
      })),
    };
  }

  /** fn_pagamento_comprador (SECURITY DEFINER, E4 passo 4.6) e fail-closed
   * do mesmo jeito que fn_breakdown_lote: 0 linhas tanto pra lote
   * inexistente quanto pra "existe mas ainda nao tem Pagamento" (nao ha
   * fluxo de criacao ainda -- so RLS/leitura nesta etapa, ver CLAUDE.md
   * secao 10) -- os dois casos viram RECURSO_NAO_ENCONTRADO, mesmo padrao
   * do resto do projeto pra RLS/ausencia de dado. */
  /** F2 (frontend): sem filtro de identidade no WHERE -- a politica
   * lote_select_authenticated (RLS, migration 20260925152119) ja permite
   * "qualquer comprador autenticado ve qualquer Lote" de proposito ("precisa
   * navegar o catalogo de lotes abertos para decidir se adere"), e
   * app_comprador ja tem GRANT SELECT em Lote desde essa mesma migration --
   * nenhum GRANT/politica novo foi necessario pra este metodo. So filtra
   * status=ABERTO (negocio: CANDIDATO/CANCELADO/etc. nao interessam pra
   * quem esta decidindo se adere) e inclui produto/hub pra UI ter o que
   * mostrar sem round-trip extra. */
  async listarDisponiveis(query: PaginacaoQuery): Promise<Paginado<unknown>> {
    const tx = this.dbContext.getTx();
    const { skip, take } = skipTake(query);
    const where = { status: 'ABERTO' as const };
    const include = {
      produto: { select: { name: true, unidadeComercial: true, precoPorUnidade: true } },
      hub: { select: { name: true, city: true } },
    };
    const [items, total] = await Promise.all([
      tx.lote.findMany({ where, skip, take, orderBy: { createdAt: 'desc' }, include }),
      tx.lote.count({ where }),
    ]);
    return paginar(items, total, query);
  }

  /** F2 (frontend): mesma logica de listarDisponiveis -- sem filtro de
   * identidade no WHERE, a politica pedidolote_own (RLS, mesma migration
   * 20260925152119) ja restringe ao proprio comprador, e o GRANT SELECT em
   * PedidoLote pra app_comprador ja existe desde sempre. PedidoLote nao tem
   * createdAt (nunca foi preenchido na E1) -- ordena por id (cuid e
   * lexicograficamente crescente com o tempo de criacao, mesma logica
   * usada por outras listagens deste projeto quando falta coluna de data). */
  async meusPedidos(query: PaginacaoQuery): Promise<Paginado<unknown>> {
    const tx = this.dbContext.getTx();
    const { skip, take } = skipTake(query);
    const include = {
      // F3: avaliacao (so o id -- so pra decidir se mostra "avaliar" ou
      // nao, sem expor nada da propria avaliacao aqui) e
      // lote.motivoCancelamento (junto com status, pra saber se
      // FORNECEDOR_NAO_DESPACHOU libera avaliacao mesmo cancelado).
      avaliacao: { select: { id: true } },
      lote: {
        select: {
          status: true,
          totalCost: true,
          motivoCancelamento: true,
          produto: { select: { name: true, unidadeComercial: true } },
          hub: { select: { name: true, city: true } },
        },
      },
    };
    const [items, total] = await Promise.all([
      tx.pedidoLote.findMany({ skip, take, orderBy: { id: 'desc' }, include }),
      tx.pedidoLote.count(),
    ]);
    return paginar(items, total, query);
  }

  async meuPagamento(loteId: string) {
    const tx = this.dbContext.getTx();
    const linhas = await tx.$queryRaw<LinhaPagamento[]>`
      SELECT * FROM fn_pagamento_comprador(${loteId})
    `;
    const pagamento = linhas[0];
    if (!pagamento) {
      throw new AppException(
        'RECURSO_NAO_ENCONTRADO',
        'pagamento nao encontrado para este lote',
        HttpStatus.NOT_FOUND,
      );
    }
    return pagamento;
  }

  private mapErro(err: unknown): AppException {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2025') {
        return new AppException('RECURSO_NAO_ENCONTRADO', 'lote nao encontrado', HttpStatus.NOT_FOUND);
      }
      if (err.code === 'P2002') {
        return new AppException(
          'COMPRADOR_JA_ADERIU',
          'comprador ja aderiu a este lote',
          HttpStatus.CONFLICT,
        );
      }
    }
    // Corrida: trigger fn_pedidolote_requer_lote_aberto rejeitou entre o
    // SELECT e o INSERT (lote deixou de estar ABERTO no meio do caminho) --
    // mesma situacao de LotesService.mapErro com fn_lote_valida_transicao.
    if (
      err instanceof Prisma.PrismaClientUnknownRequestError &&
      err.message.includes('adesao (PedidoLote) so e permitida em lote ABERTO')
    ) {
      return new AppException(
        'LOTE_JA_FECHADO',
        'adesao so e permitida em lote ABERTO',
        HttpStatus.CONFLICT,
      );
    }
    throw err;
  }
}
