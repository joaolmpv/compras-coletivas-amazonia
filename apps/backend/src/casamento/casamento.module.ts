import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { EventosModule } from '../eventos/eventos.module';
import { CasamentoController } from './casamento.controller';
import { CasamentoService } from './casamento.service';

// E5 -- job de casamento (IntencaoCompra x DisponibilidadeFornecedor).
// ScheduleModule.forRoot() fica no AppModule (uma vez so, raiz da app) --
// o @Cron em CasamentoService e descoberto automaticamente a partir dali.
@Module({
  imports: [AuthModule, AuditoriaModule, EventosModule],
  controllers: [CasamentoController],
  providers: [CasamentoService],
})
export class CasamentoModule {}
