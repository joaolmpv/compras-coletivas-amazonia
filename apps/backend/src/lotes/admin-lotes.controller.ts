import { Controller, Get, Inject, Param, UseGuards } from '@nestjs/common';
import { AdminLotesService } from './admin-lotes.service';
import { DbRoleMeta } from '../common/db-role.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';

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

  @Get(':id/breakdown')
  breakdown(@Param('id') id: string) {
    return this.adminLotes.breakdown(id);
  }
}
