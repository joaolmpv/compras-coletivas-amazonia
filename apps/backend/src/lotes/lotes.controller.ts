import { Controller, Get, Inject, Param, Post, Query, UseGuards } from '@nestjs/common';
import { LotesService } from './lotes.service';
import { DbRoleMeta } from '../common/db-role.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ListarLotesQuerySchema, type ListarLotesQuery } from './dto/lote.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';

// Sem rota publica -- nesta etapa (E4 4.4), Lote so e exposto pro proprio
// fornecedor confirmar/recusar os candidatos. Um catalogo publico de
// lotes ABERTO (pro comprador aderir) e escopo da E4 4.5 (adesao).
@Controller('lotes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('FORNECEDOR')
@DbRoleMeta('app_fornecedor')
export class LotesController {
  constructor(@Inject(LotesService) private readonly lotes: LotesService) {}

  @Get()
  listar(@Query(new ZodValidationPipe(ListarLotesQuerySchema)) query: ListarLotesQuery) {
    return this.lotes.listar(query);
  }

  @Get(':id')
  buscarPorId(@Param('id') id: string) {
    return this.lotes.buscarPorId(id);
  }

  @Post(':id/confirmar')
  confirmar(@Param('id') id: string) {
    return this.lotes.confirmar(id);
  }

  @Post(':id/recusar')
  recusar(@Param('id') id: string) {
    return this.lotes.recusar(id);
  }
}
