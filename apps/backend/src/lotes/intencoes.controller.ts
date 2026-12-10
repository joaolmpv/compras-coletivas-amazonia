import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { IntencoesService } from './intencoes.service';
import { DbRoleMeta } from '../common/db-role.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import {
  CriarIntencaoSchema,
  ListarIntencoesQuerySchema,
  type CriarIntencaoDto,
  type ListarIntencoesQuery,
} from './dto/intencao.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';
import { CurrentPrincipal, type Principal } from '../common/principal';

// Sem rota publica -- IntencaoCompra e sempre do proprio comprador
// autenticado (nunca um catalogo, diferente de Produto/Fornecedor/Hub).
@Controller('intencoes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('COMPRADOR')
@DbRoleMeta('app_comprador')
export class IntencoesController {
  constructor(@Inject(IntencoesService) private readonly intencoes: IntencoesService) {}

  @Get()
  listar(@Query(new ZodValidationPipe(ListarIntencoesQuerySchema)) query: ListarIntencoesQuery) {
    return this.intencoes.listar(query);
  }

  @Get(':id')
  buscarPorId(@Param('id') id: string) {
    return this.intencoes.buscarPorId(id);
  }

  @Post()
  criar(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(CriarIntencaoSchema)) dto: CriarIntencaoDto,
  ) {
    return this.intencoes.criar(principal.perfilId!, dto);
  }

  // "Cancelar" -- DELETE fisico (ver nota em IntencoesService.cancelar).
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async cancelar(@Param('id') id: string): Promise<void> {
    await this.intencoes.cancelar(id);
  }
}
