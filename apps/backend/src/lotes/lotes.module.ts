import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { EventosModule } from '../eventos/eventos.module';
import { IntencoesController } from './intencoes.controller';
import { IntencoesService } from './intencoes.service';
import { LotesController } from './lotes.controller';
import { LotesService } from './lotes.service';
import { AdesaoController } from './adesao.controller';
import { AdesaoService } from './adesao.service';
import { AdminLotesController } from './admin-lotes.controller';
import { AdminLotesService } from './admin-lotes.service';
import { LotesAbertosController } from './lotes-abertos.controller';
import { PedidosController } from './pedidos.controller';

// E4 -- passo 4.3 (IntencaoCompra) + 4.4 (Lote CANDIDATO/confirmacao) +
// 4.5 (adesao/rateio). Pagamento/Repasse entram no passo seguinte, no
// mesmo modulo. LotesAbertosController/PedidosController sao do F2
// (frontend) -- so leitura, delegam pro AdesaoService (sem GRANT/politica
// RLS novo, ver nota em AdesaoService.listarDisponiveis/meusPedidos).
@Module({
  imports: [AuthModule, AuditoriaModule, EventosModule],
  controllers: [
    IntencoesController,
    LotesController,
    AdesaoController,
    AdminLotesController,
    LotesAbertosController,
    PedidosController,
  ],
  providers: [IntencoesService, LotesService, AdesaoService, AdminLotesService],
})
export class LotesModule {}
