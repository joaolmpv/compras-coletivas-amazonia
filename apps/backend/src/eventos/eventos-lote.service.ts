import { Injectable } from '@nestjs/common';
import { Subject, type Observable } from 'rxjs';
import { filter } from 'rxjs/operators';
import type { StatusLote } from '@prisma/client';

export interface EventoLote {
  loteId: string;
  status: StatusLote;
  motivoCancelamento?: string | null;
  /** Compradores a notificar -- participantes (PedidoLote) para eventos
   * pos-ABERTO, ou intencoes casadas (ainda sem PedidoLote) no momento
   * em que o lote vira ABERTO/CANCELADO a partir de CANDIDATO. */
  compradorIds: string[];
  fornecedorId: string;
  timestamp: string;
}

/** Barramento de eventos em memoria, singleton (escopo default do Nest --
 * NUNCA Scope.REQUEST, precisa ser a MESMA instancia pra toda conexao SSE
 * e todo service que emite). Sem persistencia: uma conexao que reconecta
 * perde eventos emitidos enquanto estava fora do ar -- aceitavel pra
 * notificacao (nao e o canal de verdade, GET /lotes continua sendo a
 * fonte -- SSE so avisa "algo mudou, confira"). Filtragem por identidade
 * acontece AQUI, no servidor, antes de qualquer coisa ser escrita no
 * stream do cliente -- nunca manda o evento inteiro pra depois o cliente
 * decidir se e dele (isso vazaria dado de outro lote pela rede). */
@Injectable()
export class EventosLoteService {
  private readonly subject = new Subject<EventoLote>();

  emitir(evento: EventoLote): void {
    this.subject.next(evento);
  }

  paraComprador(compradorId: string): Observable<EventoLote> {
    return this.subject.asObservable().pipe(filter((evento) => evento.compradorIds.includes(compradorId)));
  }

  paraFornecedor(fornecedorId: string): Observable<EventoLote> {
    return this.subject.asObservable().pipe(filter((evento) => evento.fornecedorId === fornecedorId));
  }
}
