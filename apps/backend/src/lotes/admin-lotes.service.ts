import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { DbContextService } from '../common/db-context.service';
import { AppException } from '../common/app-exception';
import { paginar, skipTake, type Paginado, type PaginacaoQuery } from '../common/pagination';

/** Breakdown para app_admin -- sem anonimizacao (D-E: admin ve tudo por
 * design) e sem app.comprador_id de sessao, entao nao reusa
 * fn_breakdown_lote (fail-closed nela e exatamente pro caso contrario).
 * Query direta via Prisma + calculo em TS -- app_admin ja tem SELECT em
 * Lote/PedidoLote (migration 20261123170000) e, desde esta etapa, em
 * Produto (migration 20261126150000, necessario pro volumePorUnidadeM3). */
@Injectable()
export class AdminLotesService {
  constructor(@Inject(DbContextService) private readonly dbContext: DbContextService) {}

  /** Tela admin (frontend) -- lista TODOS os lotes, qualquer fornecedor
   * (D-E: admin ve tudo), com nome de produto/hub (include direto, mesmo
   * GRANT de breakdown) e nome do fornecedor (migration 20261212100000,
   * join manual em TS porque Lote nunca navega a relacao
   * produtoFornecedor por fora de checagem de FK composta). */
  async listar(query: PaginacaoQuery): Promise<Paginado<unknown>> {
    const tx = this.dbContext.getTx();
    const { skip, take } = skipTake(query);
    const [items, total] = await Promise.all([
      tx.lote.findMany({
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          produto: { select: { name: true, unidadeComercial: true } },
          hub: { select: { name: true, city: true } },
        },
      }),
      tx.lote.count(),
    ]);

    const fornecedorIds = [...new Set(items.map((l) => l.fornecedorId))];
    const fornecedores = await tx.fornecedor.findMany({
      where: { id: { in: fornecedorIds } },
      select: { id: true, name: true, reputationScore: true },
    });
    const fornecedorPorId = new Map(fornecedores.map((f) => [f.id, f]));

    const comFornecedor = items.map((lote) => ({
      ...lote,
      fornecedor: fornecedorPorId.get(lote.fornecedorId) ?? null,
    }));

    return paginar(comFornecedor, total, query);
  }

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
