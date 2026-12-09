import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { AuditoriaModule } from '../auditoria/auditoria.module';

@Module({
  imports: [
    JwtModule.register({
      secret: process.env.JWT_SECRET,
      // `as any`: @nestjs/jwt tipa expiresIn com o StringValue da lib `ms`,
      // mais estrito que `string` -- aceita o mesmo formato em runtime.
      signOptions: { expiresIn: (process.env.JWT_EXPIRES_IN ?? '15m') as any },
    }),
    // E6 -- AuthService audita login/refresh/refresh reusado/logout.
    // AuditoriaModule NAO importa AuthModule de volta (ver comentario em
    // auditoria.module.ts) -- sem ciclo.
    AuditoriaModule,
  ],
  controllers: [AuthController],
  // DbContextService NAO e provido aqui -- vem do CommonModule (@Global(),
  // importado uma unica vez em AppModule) para garantir a mesma instancia
  // request-scoped que o RlsInterceptor usa.
  providers: [AuthService, JwtAuthGuard],
  // Reexporta JwtModule, nao so JwtAuthGuard: quem importa AuthModule (ex.
  // CatalogoModule) usa @UseGuards(JwtAuthGuard) nos proprios controllers,
  // e isso faz o Nest tentar resolver as dependencias do guard (JwtService)
  // dentro do modulo IMPORTADOR -- sem reexportar JwtModule, JwtService fica
  // invisivel la e o DI falha ("JwtService... available in the CatalogoModule").
  exports: [JwtAuthGuard, JwtModule],
})
export class AuthModule {}
