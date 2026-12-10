import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DbContextService } from '../common/db-context.service';
import { AppException } from '../common/app-exception';
import { paginar, skipTake, type Paginado } from '../common/pagination';
import type { CriarAvaliacaoDto, ListarAvaliacoesQuery } from './dto/avaliacao.dto';

export type AvaliacaoPublica = {
  rating: number;
  comment: string | null;
  createdAt: Date;
};

export type ListaAvaliacoesPublica = Paginado<AvaliacaoPublica> & {
  mediaRating: number | null;
};

/** Avaliacao pos-entrega (F3) -- CRUD minimo, separado de reputacao/ (OE4,
 * que calcula sentimentScore e o indice composto a partir destas linhas,
 * ainda nao implementado). */
@Injectable()
export class AvaliacoesService {
  constructor(@Inject(DbContextService) private readonly dbContext: DbContextService) {}

  /** fornecedorId/compradorId nunca vem do payload -- compradorId do JWT
   * (principal), fornecedorId derivado do proprio pedidoLote.lote (unica
   * fonte confiavel de qual fornecedor esse pedido pertence). RLS
   * (pedidolote_own) ja restringe o findUnique a pedido do proprio
   * comprador -- id de pedido de outro comprador vira RECURSO_NAO_ENCONTRADO,
   * nunca AVALIACAO_NAO_PERMITIDA (RLS escondeu a linha, mesmo padrao do
   * resto do projeto). O trigger fn_avaliacao_requer_entregue (BEFORE
   * INSERT) e quem garante de verdade que o Lote esta ENTREGUE ou
   * CANCELADO/FORNECEDOR_NAO_DESPACHOU -- esta checagem aqui e so pra
   * achar o fornecedorId, nao e a validacao de estado. */
  async criar(compradorId: string, dto: CriarAvaliacaoDto) {
    const tx = this.dbContext.getTx();
    const pedidoLote = await tx.pedidoLote.findUnique({
      where: { id: dto.pedidoLoteId },
      include: { lote: true },
    });
    if (!pedidoLote) {
      throw new AppException('RECURSO_NAO_ENCONTRADO', 'pedido nao encontrado', HttpStatus.NOT_FOUND);
    }

    try {
      return await tx.avaliacao.create({
        data: {
          pedidoLoteId: dto.pedidoLoteId,
          compradorId,
          fornecedorId: pedidoLote.lote.fornecedorId,
          rating: dto.rating,
          comment: dto.comment,
        },
      });
    } catch (err) {
      throw this.mapErro(err);
    }
  }

  /** Rota publica (sem guard) -- qualquer um ve as avaliacoes de um
   * fornecedor (politica avaliacao_select_publico, migration
   * 20261204120000). So seleciona rating/comment/createdAt -- compradorId
   * nunca sai daqui, mesmo espirito de anonimizacao de fn_breakdown_lote.
   * mediaRating e aggregate simples (NAO e o indice composto da OE4, que
   * tambem usa sentimentScore + metricas operacionais -- ainda nao
   * calculado). */
  async listarPublicas(query: ListarAvaliacoesQuery): Promise<ListaAvaliacoesPublica> {
    const tx = this.dbContext.getTx();
    const where = { fornecedorId: query.fornecedorId };
    const { skip, take } = skipTake(query);

    const [items, total, agregado] = await Promise.all([
      tx.avaliacao.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        select: { rating: true, comment: true, createdAt: true },
      }),
      tx.avaliacao.count({ where }),
      tx.avaliacao.aggregate({ where, _avg: { rating: true } }),
    ]);

    return { ...paginar(items, total, query), mediaRating: agregado._avg.rating };
  }

  private mapErro(err: unknown): AppException {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2025') {
        return new AppException('RECURSO_NAO_ENCONTRADO', 'pedido nao encontrado', HttpStatus.NOT_FOUND);
      }
      if (err.code === 'P2002') {
        return new AppException(
          'AVALIACAO_JA_EXISTE',
          'este pedido ja foi avaliado',
          HttpStatus.CONFLICT,
        );
      }
    }
    // Trigger fn_avaliacao_requer_entregue (migration 20261112140512) faz
    // RAISE EXCEPTION generico (sem SQLSTATE proprio) -- mesma situacao de
    // fn_lote_valida_transicao em LotesService.mapErro. Todas as mensagens
    // da funcao comecam com "avaliacao" (ver a migration).
    if (err instanceof Prisma.PrismaClientUnknownRequestError && err.message.includes('avaliacao')) {
      return new AppException(
        'AVALIACAO_NAO_PERMITIDA',
        'avaliacao so e permitida com o lote entregue, ou cancelado por falta de despacho do fornecedor',
        HttpStatus.CONFLICT,
      );
    }
    throw err;
  }
}
