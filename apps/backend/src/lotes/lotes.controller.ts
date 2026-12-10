import { Controller, Get, Inject, Param, Post, Query, UseGuards } from '@nestjs/common';
import { LotesService } from './lotes.service';
import { DbRoleMeta } from '../common/db-role.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ListarLotesQuerySchema, type ListarLotesQuery } from './dto/lote.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';
import { CurrentPrincipal, type Principal } from '../common/principal';

// Sem rota publica -- este controller e so pro proprio fornecedor
// confirmar/recusar os candidatos. Adesao (passo 4.5) e um controller
// separado (AdesaoController) -- comprador aderir precisa de um lote
// que ele ja conhece o id (nenhum endpoint de listagem/descoberta de
// lotes ABERTO pro comprador ainda -- lacuna conhecida, ver CLAUDE.md
// secao 10, provavelmente resolvida quando a E5/E7 notificar o
// casamento).
@Controller('lotes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('FORNECEDOR')
@DbRoleMeta('app_fornecedor')
export class LotesController {
  constructor(@Inject(LotesService) private readonly lotes: LotesService) {}

  @Get()
  listar(@Query(new ZodValidationPipe(ListarLotesQuerySchema)) query: ListarLotesQuery) {
    return this.lotes.listar(query);
  }

  @Get(':id')
  buscarPorId(@Param('id') id: string) {
    return this.lotes.buscarPorId(id);
  }

  @Post(':id/confirmar')
  confirmar(@Param('id') id: string, @CurrentPrincipal() principal: Principal) {
    return this.lotes.confirmar(id, principal.sub);
  }

  @Post(':id/recusar')
  recusar(@Param('id') id: string, @CurrentPrincipal() principal: Principal) {
    return this.lotes.recusar(id, principal.sub);
  }

  // F3: fechamento simulado (sem logistica real) -- desbloqueia avaliacao
  // pos-entrega. Ver LotesService.fechar/despachar/entregar/marcarNaoDespachado
  // e migration 20261204120000.
  @Post(':id/fechar')
  fechar(@Param('id') id: string, @CurrentPrincipal() principal: Principal) {
    return this.lotes.fechar(id, principal.sub);
  }

  @Post(':id/despachar')
  despachar(@Param('id') id: string, @CurrentPrincipal() principal: Principal) {
    return this.lotes.despachar(id, principal.sub);
  }

  @Post(':id/entregar')
  entregar(@Param('id') id: string, @CurrentPrincipal() principal: Principal) {
    return this.lotes.entregar(id, principal.sub);
  }

  @Post(':id/marcar-nao-despachado')
  marcarNaoDespachado(@Param('id') id: string, @CurrentPrincipal() principal: Principal) {
    return this.lotes.marcarNaoDespachado(id, principal.sub);
  }

  @Get(':id/repasse')
  meuRepasse(@Param('id') id: string) {
    return this.lotes.meuRepasse(id);
  }
}
