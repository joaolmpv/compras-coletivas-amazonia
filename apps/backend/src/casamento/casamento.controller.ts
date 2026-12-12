import { Controller, HttpCode, HttpStatus, Inject, Post, UseGuards } from '@nestjs/common';
import { CasamentoService } from './casamento.service';
import { DbRoleMeta } from '../common/db-role.decorator';
import { DbContextService } from '../common/db-context.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';

/** Disparo manual do job de casamento (pra demo/teste) -- o @Cron em
 * CasamentoService ja roda a cada hora sozinho, sem transacao de
 * requisicao nenhuma pra reusar. Aqui, dentro de uma requisicao HTTP,
 * passamos a transacao por-requisicao do RlsInterceptor (app_admin) pro
 * service reusar (troca pra app_service DENTRO dela) -- ver o
 * doc-comment de CasamentoService.executar pro bug que isso corrige
 * (deadlock de conexao sob connection_limit=1 no Supabase). */
@Controller('admin/casamento')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@DbRoleMeta('app_admin')
export class CasamentoController {
  constructor(
    @Inject(CasamentoService) private readonly casamento: CasamentoService,
    @Inject(DbContextService) private readonly dbContext: DbContextService,
  ) {}

  @Post('executar')
  @HttpCode(HttpStatus.OK)
  executar() {
    return this.casamento.executar(this.dbContext.getTx());
  }
}
