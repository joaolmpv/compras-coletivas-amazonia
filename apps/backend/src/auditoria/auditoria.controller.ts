import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import { AuditoriaService } from './auditoria.service';
import { DbContextService } from '../common/db-context.service';
import { DbRoleMeta } from '../common/db-role.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';

/** app_admin ja tem GRANT SELECT direto em LogAuditoria (migration
 * 20261209120000, D-E: admin ve tudo) -- recalcula a cadeia inteira
 * dentro da transacao por requisicao que o RlsInterceptor abre (SET
 * LOCAL ROLE app_admin), igual AdminLotesController. */
@Controller('admin/auditoria')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@DbRoleMeta('app_admin')
export class AuditoriaController {
  constructor(
    @Inject(AuditoriaService) private readonly auditoria: AuditoriaService,
    @Inject(DbContextService) private readonly dbContext: DbContextService,
  ) {}

  @Get('verificar')
  verificar() {
    return this.auditoria.verificarCadeia(this.dbContext.getTx());
  }
}
