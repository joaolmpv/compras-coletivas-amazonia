import { Body, Controller, Get, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { AdesaoService } from './adesao.service';
import { DbRoleMeta } from '../common/db-role.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AderirLoteSchema, type AderirLoteDto } from './dto/pedido-lote.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';
import { CurrentPrincipal, type Principal } from '../common/principal';

// Controller separado de LotesController (fornecedor) -- mesma rota base
// "/lotes", mas @DbRoleMeta e fixo por rota: aqui sempre app_comprador.
@Controller('lotes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('COMPRADOR')
@DbRoleMeta('app_comprador')
export class AdesaoController {
  constructor(@Inject(AdesaoService) private readonly adesao: AdesaoService) {}

  @Post(':id/aderir')
  aderir(
    @Param('id') id: string,
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(AderirLoteSchema)) dto: AderirLoteDto,
  ) {
    return this.adesao.aderir(principal.perfilId!, id, dto, principal.sub);
  }

  @Get(':id/breakdown')
  breakdown(@Param('id') id: string, @CurrentPrincipal() principal: Principal) {
    return this.adesao.breakdown(principal.perfilId!, id);
  }

  @Get(':id/pagamento')
  meuPagamento(@Param('id') id: string) {
    return this.adesao.meuPagamento(id);
  }
}
