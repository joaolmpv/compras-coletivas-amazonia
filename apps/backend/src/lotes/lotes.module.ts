import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { IntencoesController } from './intencoes.controller';
import { IntencoesService } from './intencoes.service';

// E4 -- primeira peca (passo 4.3, IntencaoCompra). Lote/PedidoLote/
// breakdown/pagamento entram nos passos seguintes, no mesmo modulo.
@Module({
  imports: [AuthModule],
  controllers: [IntencoesController],
  providers: [IntencoesService],
})
export class LotesModule {}
