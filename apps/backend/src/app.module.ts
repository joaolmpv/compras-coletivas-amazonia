import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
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

@Module({
  imports: [
    ScheduleModule.forRoot(),
    PrismaModule,
    CommonModule,
    AuthModule,
    CatalogoModule,
    LotesModule,
    CasamentoModule,
    AvaliacoesModule,
    ReputacaoModule,
    AuditoriaModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_INTERCEPTOR, useClass: RlsInterceptor },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
