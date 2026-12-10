import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { AdesaoService } from './adesao.service';
import { DbRoleMeta } from '../common/db-role.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PaginacaoQuerySchema, type PaginacaoQuery } from '../common/pagination';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';

// Historico de adesao (PedidoLote) do proprio comprador -- F2 (frontend).
// Path "pedidos" (nao sob "/lotes/...") pelo mesmo motivo de
// LotesAbertosController: evita qualquer ambiguidade com GET /lotes/:id.
@Controller('pedidos')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('COMPRADOR')
@DbRoleMeta('app_comprador')
export class PedidosController {
  constructor(@Inject(AdesaoService) private readonly adesao: AdesaoService) {}

  @Get()
  listar(@Query(new ZodValidationPipe(PaginacaoQuerySchema)) query: PaginacaoQuery) {
    return this.adesao.meusPedidos(query);
  }
}
