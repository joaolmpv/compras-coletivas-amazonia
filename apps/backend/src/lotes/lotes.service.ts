import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DbContextService } from '../common/db-context.service';
import { AppException } from '../common/app-exception';
import { paginar, skipTake, type Paginado } from '../common/pagination';
import type { ListarLotesQuery } from './dto/lote.dto';

@Injectable()
export class LotesService {
  constructor(@Inject(DbContextService) private readonly dbContext: DbContextService) {}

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
  async confirmar(id: string) {
    await this.exigirCandidato(id);
    const tx = this.dbContext.getTx();
    try {
      return await tx.lote.update({ where: { id }, data: { status: 'ABERTO' } });
    } catch (err) {
      throw this.mapErro(err);
    }
  }

  /** CANDIDATO -> CANCELADO (FORNECEDOR_RECUSOU). Mesma logica de confirmar. */
  async recusar(id: string) {
    await this.exigirCandidato(id);
    const tx = this.dbContext.getTx();
    try {
      return await tx.lote.update({
        where: { id },
        data: { status: 'CANCELADO', motivoCancelamento: 'FORNECEDOR_RECUSOU' },
      });
    } catch (err) {
      throw this.mapErro(err);
    }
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
   * exatamente como o resto do projeto trata "RLS escondeu a linha". */
  private async exigirCandidato(id: string): Promise<void> {
    const lote = await this.buscarPorId(id);
    if (lote.status !== 'CANDIDATO') {
      throw new AppException(
        'TRANSICAO_INVALIDA',
        'transicao de status do lote nao e permitida nesse estado',
        HttpStatus.CONFLICT,
      );
    }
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
