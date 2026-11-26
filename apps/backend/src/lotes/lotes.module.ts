import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { IntencoesController } from './intencoes.controller';
import { IntencoesService } from './intencoes.service';
import { LotesController } from './lotes.controller';
import { LotesService } from './lotes.service';

// E4 -- passo 4.3 (IntencaoCompra) + 4.4 (Lote CANDIDATO/confirmacao).
// PedidoLote/breakdown/pagamento entram nos passos seguintes, no mesmo modulo.
@Module({
  imports: [AuthModule],
  controllers: [IntencoesController, LotesController],
  providers: [IntencoesService, LotesService],
})
export class LotesModule {}
