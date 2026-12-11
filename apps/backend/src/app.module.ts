import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { CommonModule } from './common/common.module';
import { RlsInterceptor } from './common/rls.interceptor';
import { HttpExceptionFilter } from './common/http-exception.filter';
import { AuthModule } from './auth/auth.module';
import { CatalogoModule } from './catalogo/catalogo.module';
import { LotesModule } from './lotes/lotes.module';
import { CasamentoModule } from './casamento/casamento.module';
import { AvaliacoesModule } from './avaliacoes/avaliacoes.module';
import { ReputacaoModule } from './reputacao/reputacao.module';
import { AuditoriaModule } from './auditoria/auditoria.module';
import { EventosModule } from './eventos/eventos.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    // E7 (rate limiting) -- limite 'default' generico (todas as rotas) +
    // override mais estrito via @Throttle({ default: {...} }) em
    // login/cadastro/refresh (AuthController). Valores lidos do .env a
    // cada requisicao (Resolvable<number> como funcao, nao literal) --
    // test/jest.setup.ts afrouxa os dois pra nao quebrar o resto do
    // e2e (que cria muitas contas via /auth/*); o teste dedicado de
    // rate limiting reaperta so o THROTTLE_AUTH_* antes de rodar.
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: () => Number(process.env.THROTTLE_TTL_MS ?? 60_000),
        limit: () => Number(process.env.THROTTLE_LIMIT ?? 120),
      },
    ]),
    PrismaModule,
    CommonModule,
    AuthModule,
    CatalogoModule,
    LotesModule,
    CasamentoModule,
    AvaliacoesModule,
    ReputacaoModule,
    AuditoriaModule,
    EventosModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_INTERCEPTOR, useClass: RlsInterceptor },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
