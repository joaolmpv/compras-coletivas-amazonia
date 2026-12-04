import { Body, Controller, Get, Inject, Post, Query, UseGuards } from '@nestjs/common';
import { AvaliacoesService } from './avaliacoes.service';
import { DbRoleMeta } from '../common/db-role.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import {
  CriarAvaliacaoSchema,
  ListarAvaliacoesQuerySchema,
  type CriarAvaliacaoDto,
  type ListarAvaliacoesQuery,
} from './dto/avaliacao.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';
import { CurrentPrincipal, type Principal } from '../common/principal';

@Controller('avaliacoes')
export class AvaliacoesController {
  constructor(@Inject(AvaliacoesService) private readonly avaliacoes: AvaliacoesService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('COMPRADOR')
  @DbRoleMeta('app_comprador')
  criar(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(CriarAvaliacaoSchema)) dto: CriarAvaliacaoDto,
  ) {
    return this.avaliacoes.criar(principal.perfilId!, dto);
  }

  // Publico -- @DbRoleMeta obrigatorio mesmo assim (ver nota em
  // ProdutosController). "Historico de avaliacoes publicas" (F3, roadmap).
  @Get()
  @DbRoleMeta('app_comprador')
  listarPublicas(@Query(new ZodValidationPipe(ListarAvaliacoesQuerySchema)) query: ListarAvaliacoesQuery) {
    return this.avaliacoes.listarPublicas(query);
  }
}
