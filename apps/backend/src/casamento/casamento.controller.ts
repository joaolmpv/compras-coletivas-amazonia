import { Controller, HttpCode, HttpStatus, Inject, Post, UseGuards } from '@nestjs/common';
import { CasamentoService } from './casamento.service';
import { DbRoleMeta } from '../common/db-role.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';

/** Disparo manual do job de casamento (pra demo/teste) -- o @Cron em
 * CasamentoService ja roda a cada hora sozinho. CasamentoService.executar
 * abre a PROPRIA transacao (SET LOCAL ROLE app_service) -- a transacao
 * que o RlsInterceptor abre pra esta rota (app_admin) nao e usada pelo
 * service, mas @DbRoleMeta continua obrigatorio em toda rota (fail-closed). */
@Controller('admin/casamento')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@DbRoleMeta('app_admin')
export class CasamentoController {
  constructor(@Inject(CasamentoService) private readonly casamento: CasamentoService) {}

  @Post('executar')
  @HttpCode(HttpStatus.OK)
  executar() {
    return this.casamento.executar();
  }
}
