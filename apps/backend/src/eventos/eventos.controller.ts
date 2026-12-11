import { Controller, Get, Inject, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import type { Observable } from 'rxjs';
import { EventosLoteService, type EventoLote } from './eventos-lote.service';
import { DbRoleMeta } from '../common/db-role.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';
import { CurrentPrincipal, type Principal } from '../common/principal';

/** E7 -- SSE de mudanca de status de Lote. Usa @Res() direto (resposta
 * manual, nunca o retorno automatico do Nest) de proposito: o metodo do
 * controller so faz a configuracao (headers + subscribe) e retorna quase
 * imediatamente -- a conexao continua viva escrevendo eventos por fora
 * da Promise que o RlsInterceptor espera. Isso evita manter a transacao
 * por-requisicao (SET LOCAL ROLE) aberta pelo tempo de vida da conexao
 * SSE (que pode ser minutos/horas) -- a trasacao comita quase que
 * instantaneamente, igual a qualquer outra rota; a conexao SSE em si
 * nunca toca o banco (o evento ja vem com os ids resolvidos por quem
 * emitiu). @DbRoleMeta continua obrigatorio (fail-closed do interceptor),
 * mas e so formal aqui -- nenhuma query roda com ele. */
@Controller('eventos/lotes')
export class EventosController {
  constructor(@Inject(EventosLoteService) private readonly eventos: EventosLoteService) {}

  @Get('comprador')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('COMPRADOR')
  @DbRoleMeta('app_comprador')
  streamComprador(@Res() res: Response, @CurrentPrincipal() principal: Principal): void {
    this.iniciarStream(res, this.eventos.paraComprador(principal.perfilId!));
  }

  @Get('fornecedor')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('FORNECEDOR')
  @DbRoleMeta('app_fornecedor')
  streamFornecedor(@Res() res: Response, @CurrentPrincipal() principal: Principal): void {
    this.iniciarStream(res, this.eventos.paraFornecedor(principal.perfilId!));
  }

  private iniciarStream(res: Response, observable: Observable<EventoLote>): void {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    // Comentario SSE (":") -- forca os headers a saírem já, sem esperar o
    // primeiro evento real; alguns proxies/clientes só consideram a
    // conexão "aberta" depois do primeiro byte do corpo.
    res.write(':ok\n\n');

    const subscription = observable.subscribe((evento) => {
      res.write(`event: lote-status\ndata: ${JSON.stringify(evento)}\n\n`);
    });

    res.on('close', () => subscription.unsubscribe());
  }
}
