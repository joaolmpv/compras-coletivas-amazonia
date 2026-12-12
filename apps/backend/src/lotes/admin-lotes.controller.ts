import { Controller, Get, Inject, Param, Query, UseGuards } from '@nestjs/common';
import { AdminLotesService } from './admin-lotes.service';
import { DbRoleMeta } from '../common/db-role.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PaginacaoQuerySchema, type PaginacaoQuery } from '../common/pagination';

// Path proprio ("/admin/lotes", nao "/lotes") -- primeira rota admin da
// aplicacao. Nao reusa "/lotes/:id/breakdown": @DbRoleMeta e fixo por
// rota, nao dá pra uma unica rota alternar entre app_comprador e
// app_admin dependendo do papel de quem chama.
@Controller('admin/lotes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@DbRoleMeta('app_admin')
export class AdminLotesController {
  constructor(@Inject(AdminLotesService) private readonly adminLotes: AdminLotesService) {}

  @Get()
  listar(@Query(new ZodValidationPipe(PaginacaoQuerySchema)) query: PaginacaoQuery) {
    return this.adminLotes.listar(query);
  }

  @Get(':id/breakdown')
  breakdown(@Param('id') id: string) {
    return this.adminLotes.breakdown(id);
  }

  @Get(':id/pagamento')
  pagamentos(@Param('id') id: string) {
    return this.adminLotes.pagamentos(id);
  }

  @Get(':id/repasse')
  repasse(@Param('id') id: string) {
    return this.adminLotes.repasse(id);
  }
}
