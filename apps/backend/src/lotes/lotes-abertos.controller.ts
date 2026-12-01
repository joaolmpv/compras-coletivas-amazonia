import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { AdesaoService } from './adesao.service';
import { DbRoleMeta } from '../common/db-role.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PaginacaoQuerySchema, type PaginacaoQuery } from '../common/pagination';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';

// Path PROPRIO (nao "/lotes/..."), de proposito: LotesController
// (fornecedor, mesmo modulo) ja registra GET /lotes/:id -- um
// GET /lotes/<qualquer-coisa> colidiria com esse :id, porque o Nest/Express
// casam rota por ORDEM DE REGISTRO dos controllers (lotes.module.ts regista
// LotesController antes), nao por especificidade de path. Um path proprio
// elimina essa ambiguidade de vez, mesmo custando um pouco de simetria com
// o resto da nomenclatura do modulo.
@Controller('lotes-abertos')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('COMPRADOR')
@DbRoleMeta('app_comprador')
export class LotesAbertosController {
  constructor(@Inject(AdesaoService) private readonly adesao: AdesaoService) {}

  @Get()
  listar(@Query(new ZodValidationPipe(PaginacaoQuerySchema)) query: PaginacaoQuery) {
    return this.adesao.listarDisponiveis(query);
  }
}
