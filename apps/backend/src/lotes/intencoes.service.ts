import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DbContextService } from '../common/db-context.service';
import { AppException } from '../common/app-exception';
import { paginar, skipTake, type Paginado } from '../common/pagination';
import type { CriarIntencaoDto, ListarIntencoesQuery } from './dto/intencao.dto';

@Injectable()
export class IntencoesService {
  constructor(@Inject(DbContextService) private readonly dbContext: DbContextService) {}

  /** Sem filtro de compradorId no WHERE -- a politica intencaocompra_own
   * (RLS) ja restringe o findMany as linhas do proprio comprador. */
  async listar(query: ListarIntencoesQuery): Promise<Paginado<unknown>> {
    const tx = this.dbContext.getTx();
    const { skip, take } = skipTake(query);
    const [items, total] = await Promise.all([
      tx.intencaoCompra.findMany({ skip, take, orderBy: { createdAt: 'desc' } }),
      tx.intencaoCompra.count(),
    ]);
    return paginar(items, total, query);
  }

  async buscarPorId(id: string) {
    const tx = this.dbContext.getTx();
    const intencao = await tx.intencaoCompra.findUnique({ where: { id } });
    if (!intencao) {
      throw new AppException(
        'RECURSO_NAO_ENCONTRADO',
        'intencao de compra nao encontrada',
        HttpStatus.NOT_FOUND,
      );
    }
    return intencao;
  }

  /** compradorId vem do JWT, nunca do payload -- mesmo padrao de
   * ProdutosService.criar/DisponibilidadesService.criar. */
  async criar(compradorId: string, dto: CriarIntencaoDto) {
    const tx = this.dbContext.getTx();
    try {
      return await tx.intencaoCompra.create({ data: { ...dto, compradorId } });
    } catch (err) {
      throw this.mapErro(err);
    }
  }

  /** "Cancelar" e DELETE fisico -- IntencaoCompra e explicitamente sem
   * compromisso financeiro (D-B), sem motivo pra preservar historico de
   * cancelamento. WHERE e so `{ id }` -- quem restringe a propria linha e
   * a politica intencaocompra_own_delete. */
  async cancelar(id: string): Promise<void> {
    const tx = this.dbContext.getTx();
    try {
      await tx.intencaoCompra.delete({ where: { id } });
    } catch (err) {
      throw this.mapErro(err);
    }
  }

  private mapErro(err: unknown): AppException {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2025') {
        return new AppException(
          'RECURSO_NAO_ENCONTRADO',
          'intencao de compra nao encontrada',
          HttpStatus.NOT_FOUND,
        );
      }
      if (err.code === 'P2003') {
        return new AppException(
          'RECURSO_NAO_ENCONTRADO',
          'produto ou hub informado nao existe',
          HttpStatus.NOT_FOUND,
        );
      }
    }
    throw err;
  }
}
