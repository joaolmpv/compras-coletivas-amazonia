import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { EventosController } from './eventos.controller';
import { EventosLoteService } from './eventos-lote.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

// E7 (SSE) -- EventosLoteService e singleton (escopo default), exportado
// pra LotesModule/CasamentoModule poderem emitir. Mesmo motivo de
// AuditoriaModule pra nao importar AuthModule: nenhum ciclo esperado
// hoje, mas registrar o JwtModule/JwtAuthGuard localmente mantem este
// modulo independente de qualquer outro que vier a depender dele.
@Module({
  imports: [
    JwtModule.register({
      secret: process.env.JWT_SECRET,
      signOptions: { expiresIn: (process.env.JWT_EXPIRES_IN ?? '15m') as any },
    }),
  ],
  controllers: [EventosController],
  providers: [EventosLoteService, JwtAuthGuard],
  exports: [EventosLoteService],
})
export class EventosModule {}
