import { EventosController } from './eventos.controller';
import { EventosLoteService, type EventoLote } from './eventos-lote.service';
import { Subject } from 'rxjs';
import type { Principal } from '../common/principal';

function buildResMock() {
  const listeners: Record<string, () => void> = {};
  return {
    writeHead: jest.fn(),
    write: jest.fn(),
    on: jest.fn((evento: string, cb: () => void) => {
      listeners[evento] = cb;
    }),
    emitirClose: () => listeners.close?.(),
  };
}

describe('EventosController', () => {
  let eventos: { paraComprador: jest.Mock; paraFornecedor: jest.Mock };
  let controller: EventosController;

  beforeEach(() => {
    eventos = { paraComprador: jest.fn(), paraFornecedor: jest.fn() };
    controller = new EventosController(eventos as unknown as EventosLoteService);
  });

  it('streamComprador abre SSE com os headers certos e assina paraComprador(perfilId)', () => {
    const subject = new Subject<EventoLote>();
    eventos.paraComprador.mockReturnValue(subject.asObservable());
    const res = buildResMock();
    const principal: Principal = { sub: 'usr-1', role: 'COMPRADOR', perfilId: 'c1' };

    controller.streamComprador(res as never, principal);

    expect(eventos.paraComprador).toHaveBeenCalledWith('c1');
    expect(res.writeHead).toHaveBeenCalledWith(
      200,
      expect.objectContaining({ 'Content-Type': 'text/event-stream' }),
    );
    expect(res.write).toHaveBeenCalledWith(':ok\n\n');
  });

  it('streamComprador escreve cada evento emitido no formato SSE (event: + data:)', () => {
    const subject = new Subject<EventoLote>();
    eventos.paraComprador.mockReturnValue(subject.asObservable());
    const res = buildResMock();
    controller.streamComprador(res as never, { sub: 'usr-1', role: 'COMPRADOR', perfilId: 'c1' });

    const evento: EventoLote = {
      loteId: 'l1',
      status: 'ABERTO',
      compradorIds: ['c1'],
      fornecedorId: 'f1',
      timestamp: '2026-12-11T00:00:00.000Z',
    };
    subject.next(evento);

    expect(res.write).toHaveBeenCalledWith(`event: lote-status\ndata: ${JSON.stringify(evento)}\n\n`);
  });

  it('streamComprador desinscreve quando a conexao fecha (res "close")', () => {
    const subject = new Subject<EventoLote>();
    eventos.paraComprador.mockReturnValue(subject.asObservable());
    const res = buildResMock();
    controller.streamComprador(res as never, { sub: 'usr-1', role: 'COMPRADOR', perfilId: 'c1' });

    res.emitirClose();
    // Depois do close, um evento emitido no subject nao deveria mais
    // gerar nenhuma escrita NOVA alem da inicial (":ok").
    const chamadasAntes = res.write.mock.calls.length;
    subject.next({
      loteId: 'l1',
      status: 'ABERTO',
      compradorIds: ['c1'],
      fornecedorId: 'f1',
      timestamp: '2026-12-11T00:00:00.000Z',
    });
    expect(res.write.mock.calls.length).toBe(chamadasAntes);
  });

  it('streamFornecedor assina paraFornecedor(perfilId), nao paraComprador', () => {
    const subject = new Subject<EventoLote>();
    eventos.paraFornecedor.mockReturnValue(subject.asObservable());
    const res = buildResMock();
    controller.streamFornecedor(res as never, { sub: 'usr-1', role: 'FORNECEDOR', perfilId: 'f1' });

    expect(eventos.paraFornecedor).toHaveBeenCalledWith('f1');
    expect(eventos.paraComprador).not.toHaveBeenCalled();
  });
});
