import { LotesController } from './lotes.controller';
import { LotesService } from './lotes.service';
import type { Principal } from '../common/principal';

const principal: Principal = { sub: 'usr-1', role: 'FORNECEDOR', perfilId: 'forn-1' };

describe('LotesController', () => {
  let lotes: Partial<Record<keyof LotesService, jest.Mock>>;
  let controller: LotesController;

  beforeEach(() => {
    lotes = {
      listar: jest.fn().mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 }),
      buscarPorId: jest.fn().mockResolvedValue({ id: 'l1' }),
      confirmar: jest.fn().mockResolvedValue({ id: 'l1', status: 'ABERTO' }),
      recusar: jest.fn().mockResolvedValue({ id: 'l1', status: 'CANCELADO' }),
      fechar: jest.fn().mockResolvedValue({ id: 'l1', status: 'FECHADO' }),
      despachar: jest.fn().mockResolvedValue({ id: 'l1', status: 'DESPACHADO' }),
      entregar: jest.fn().mockResolvedValue({ id: 'l1', status: 'ENTREGUE' }),
      marcarNaoDespachado: jest.fn().mockResolvedValue({ id: 'l1', status: 'CANCELADO' }),
      meuRepasse: jest.fn().mockResolvedValue({ id: 'r1' }),
    };
    controller = new LotesController(lotes as unknown as LotesService);
  });

  it('listar delega ao service com a query', async () => {
    const query = { page: 1, pageSize: 20 };
    await controller.listar(query);
    expect(lotes.listar).toHaveBeenCalledWith(query);
  });

  it('buscarPorId delega ao service', async () => {
    await expect(controller.buscarPorId('l1')).resolves.toEqual({ id: 'l1' });
  });

  it('confirmar delega ao service com o ator (atorId -- E6)', async () => {
    await controller.confirmar('l1', principal);
    expect(lotes.confirmar).toHaveBeenCalledWith('l1', 'usr-1');
  });

  it('recusar delega ao service com o ator (atorId -- E6)', async () => {
    await controller.recusar('l1', principal);
    expect(lotes.recusar).toHaveBeenCalledWith('l1', 'usr-1');
  });

  it('fechar delega ao service com o ator (atorId -- E6)', async () => {
    await controller.fechar('l1', principal);
    expect(lotes.fechar).toHaveBeenCalledWith('l1', 'usr-1');
  });

  it('despachar delega ao service com o ator (atorId -- E6)', async () => {
    await controller.despachar('l1', principal);
    expect(lotes.despachar).toHaveBeenCalledWith('l1', 'usr-1');
  });

  it('entregar delega ao service com o ator (atorId -- E6)', async () => {
    await controller.entregar('l1', principal);
    expect(lotes.entregar).toHaveBeenCalledWith('l1', 'usr-1');
  });

  it('marcarNaoDespachado delega ao service com o ator (atorId -- E6)', async () => {
    await controller.marcarNaoDespachado('l1', principal);
    expect(lotes.marcarNaoDespachado).toHaveBeenCalledWith('l1', 'usr-1');
  });

  it('meuRepasse delega ao service', async () => {
    await controller.meuRepasse('l1');
    expect(lotes.meuRepasse).toHaveBeenCalledWith('l1');
  });
});
