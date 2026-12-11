import { EventosLoteService, type EventoLote } from './eventos-lote.service';
import { firstValueFrom, toArray, take } from 'rxjs';

function evento(overrides: Partial<EventoLote> = {}): EventoLote {
  return {
    loteId: 'l1',
    status: 'ABERTO',
    compradorIds: ['c1', 'c2'],
    fornecedorId: 'f1',
    timestamp: '2026-12-11T00:00:00.000Z',
    ...overrides,
  };
}

describe('EventosLoteService', () => {
  let service: EventosLoteService;

  beforeEach(() => {
    service = new EventosLoteService();
  });

  it('paraComprador so recebe eventos cujo compradorIds inclui o compradorId', async () => {
    const recebidos = firstValueFrom(service.paraComprador('c1').pipe(take(1)));

    service.emitir(evento({ loteId: 'l-de-outro', compradorIds: ['c9'] })); // nao deveria aparecer
    service.emitir(evento({ loteId: 'l1', compradorIds: ['c1', 'c2'] })); // deveria aparecer

    const resultado = await recebidos;
    expect(resultado.loteId).toBe('l1');
  });

  it('paraComprador NUNCA emite um evento de lote do qual o comprador nao participa (isolamento)', async () => {
    const eventosRecebidos: EventoLote[] = [];
    const subscription = service.paraComprador('c1').subscribe((e) => eventosRecebidos.push(e));

    service.emitir(evento({ loteId: 'l-de-outro-comprador', compradorIds: ['c9', 'c8'] }));
    service.emitir(evento({ loteId: 'l-sem-nenhum-comprador-interessado', compradorIds: [] }));

    subscription.unsubscribe();
    expect(eventosRecebidos).toHaveLength(0);
  });

  it('paraFornecedor so recebe eventos cujo fornecedorId bate exatamente', async () => {
    const eventosRecebidos: EventoLote[] = [];
    const subscription = service.paraFornecedor('f1').subscribe((e) => eventosRecebidos.push(e));

    service.emitir(evento({ loteId: 'l-de-outro-fornecedor', fornecedorId: 'f9' }));
    service.emitir(evento({ loteId: 'l1', fornecedorId: 'f1' }));

    subscription.unsubscribe();
    expect(eventosRecebidos).toHaveLength(1);
    expect(eventosRecebidos[0].loteId).toBe('l1');
  });

  it('um evento pode ir pros dois streams (comprador E fornecedor) ao mesmo tempo, sem interferir', async () => {
    const recebidosComprador: EventoLote[] = [];
    const recebidosFornecedor: EventoLote[] = [];
    const sub1 = service.paraComprador('c1').subscribe((e) => recebidosComprador.push(e));
    const sub2 = service.paraFornecedor('f1').subscribe((e) => recebidosFornecedor.push(e));

    service.emitir(evento({ loteId: 'l1', compradorIds: ['c1'], fornecedorId: 'f1' }));

    sub1.unsubscribe();
    sub2.unsubscribe();
    expect(recebidosComprador).toHaveLength(1);
    expect(recebidosFornecedor).toHaveLength(1);
  });

  it('multiplos eventos emitidos em sequencia chegam na ordem certa pro mesmo assinante', async () => {
    const stream = firstValueFrom(service.paraComprador('c1').pipe(take(3), toArray()));

    service.emitir(evento({ status: 'ABERTO' }));
    service.emitir(evento({ status: 'FECHADO' }));
    service.emitir(evento({ status: 'DESPACHADO' }));

    const recebidos = await stream;
    expect(recebidos.map((e) => e.status)).toEqual(['ABERTO', 'FECHADO', 'DESPACHADO']);
  });
});
