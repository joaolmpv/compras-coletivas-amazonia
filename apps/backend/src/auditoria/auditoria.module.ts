import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuditoriaController } from './auditoria.controller';
import { AuditoriaService } from './auditoria.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

// E6 -- hash encadeado em LogAuditoria + endpoint de verificacao de
// integridade (admin). AuditoriaService e exportado -- LotesService,
// CasamentoService, AdesaoService e AuthService chamam
// AuditoriaService.registrar(tx, ...) de dentro das PROPRIAS transacoes
// (nunca abre uma transacao propria pra isso -- ver auditoria.service.ts).
//
// NAO importa AuthModule (diferente de CasamentoModule/LotesModule) --
// AuthService precisa de AuditoriaService (pra auditar login/refresh/
// logout), e isso criaria um ciclo AuthModule -> AuditoriaModule ->
// AuthModule. Registra o proprio JwtModule (mesma config) + JwtAuthGuard
// como provider local -- JwtAuthGuard so depende de JwtService, nunca de
// AuthService, entao isso resolve sem duplicar nenhum estado real (o
// token so e assinado/verificado com o mesmo JWT_SECRET).
@Module({
  imports: [
    JwtModule.register({
      secret: process.env.JWT_SECRET,
      signOptions: { expiresIn: (process.env.JWT_EXPIRES_IN ?? '15m') as any },
    }),
  ],
  controllers: [AuditoriaController],
  providers: [AuditoriaService, JwtAuthGuard],
  exports: [AuditoriaService],
})
export class AuditoriaModule {}
