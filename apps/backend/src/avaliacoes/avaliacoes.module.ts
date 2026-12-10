import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AvaliacoesController } from './avaliacoes.controller';
import { AvaliacoesService } from './avaliacoes.service';

// F3 -- avaliacao pos-entrega. Separado de reputacao/ (OE4), que fica
// reservado pro calculo de sentimentScore + indice composto a partir
// destas avaliacoes, ainda nao implementado.
@Module({
  imports: [AuthModule],
  controllers: [AvaliacoesController],
  providers: [AvaliacoesService],
})
export class AvaliacoesModule {}
