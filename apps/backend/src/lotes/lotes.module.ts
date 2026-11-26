import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { IntencoesController } from './intencoes.controller';
import { IntencoesService } from './intencoes.service';
import { LotesController } from './lotes.controller';
import { LotesService } from './lotes.service';
import { AdesaoController } from './adesao.controller';
import { AdesaoService } from './adesao.service';
import { AdminLotesController } from './admin-lotes.controller';
import { AdminLotesService } from './admin-lotes.service';

// E4 -- passo 4.3 (IntencaoCompra) + 4.4 (Lote CANDIDATO/confirmacao) +
// 4.5 (adesao/rateio). Pagamento/Repasse entram no passo seguinte, no
// mesmo modulo.
@Module({
  imports: [AuthModule],
  controllers: [IntencoesController, LotesController, AdesaoController, AdminLotesController],
  providers: [IntencoesService, LotesService, AdesaoService, AdminLotesService],
})
export class LotesModule {}
