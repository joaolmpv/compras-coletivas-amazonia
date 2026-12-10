import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { DbContextService } from '../common/db-context.service';
import { AppException } from '../common/app-exception';

/** Breakdown para app_admin -- sem anonimizacao (D-E: admin ve tudo por
 * design) e sem app.comprador_id de sessao, entao nao reusa
 * fn_breakdown_lote (fail-closed nela e exatamente pro caso contrario).
 * Query direta via Prisma + calculo em TS -- app_admin ja tem SELECT em
 * Lote/PedidoLote (migration 20261123170000) e, desde esta etapa, em
 * Produto (migration 20261126150000, necessario pro volumePorUnidadeM3). */
@Injectable()
export class AdminLotesService {
  constructor(@Inject(DbContextService) private readonly dbContext: DbContextService) {}

  async breakdown(loteId: string) {
    const tx = this.dbContext.getTx();
    const lote = await tx.lote.findUnique({
      where: { id: loteId },
      include: { produto: true, pedidosLote: true },
    });
    if (!lote) {
      throw new AppException('RECURSO_NAO_ENCONTRADO', 'lote nao encontrado', HttpStatus.NOT_FOUND);
    }

    const totalQuantidade = lote.pedidosLote.reduce((acc, p) => acc + p.quantidade, 0);

    return {
      loteId: lote.id,
      status: lote.status,
      totalCost: lote.totalCost,
      participantes: lote.pedidosLote.map((p) => ({
        compradorId: p.compradorId,
        quantidade: p.quantidade,
        volumeM3: p.quantidade * lote.produto.volumePorUnidadeM3,
        costShare:
          lote.totalCost == null || totalQuantidade === 0
            ? null
            : (lote.totalCost * p.quantidade) / totalQuantidade,
      })),
    };
  }

  /** admin ve TODOS os Pagamento do lote (um por PedidoLote), sem
   * anonimizacao -- diferente de AdesaoService.meuPagamento (comprador,
   * so a propria linha via fn_pagamento_comprador). */
  async pagamentos(loteId: string) {
    const tx = this.dbContext.getTx();
    const lote = await tx.lote.findUnique({ where: { id: loteId } });
    if (!lote) {
      throw new AppException('RECURSO_NAO_ENCONTRADO', 'lote nao encontrado', HttpStatus.NOT_FOUND);
    }
    return tx.pagamento.findMany({ where: { pedidoLote: { loteId } } });
  }

  async repasse(loteId: string) {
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
}
