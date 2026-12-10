import { LotesController } from './lotes.controller';
import { LotesService } from './lotes.service';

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

  it('confirmar delega ao service', async () => {
    await controller.confirmar('l1');
    expect(lotes.confirmar).toHaveBeenCalledWith('l1');
  });

  it('recusar delega ao service', async () => {
    await controller.recusar('l1');
    expect(lotes.recusar).toHaveBeenCalledWith('l1');
  });

  it('fechar delega ao service', async () => {
    await controller.fechar('l1');
    expect(lotes.fechar).toHaveBeenCalledWith('l1');
  });

  it('despachar delega ao service', async () => {
    await controller.despachar('l1');
    expect(lotes.despachar).toHaveBeenCalledWith('l1');
  });

  it('entregar delega ao service', async () => {
    await controller.entregar('l1');
    expect(lotes.entregar).toHaveBeenCalledWith('l1');
  });

  it('marcarNaoDespachado delega ao service', async () => {
    await controller.marcarNaoDespachado('l1');
    expect(lotes.marcarNaoDespachado).toHaveBeenCalledWith('l1');
  });

  it('meuRepasse delega ao service', async () => {
    await controller.meuRepasse('l1');
    expect(lotes.meuRepasse).toHaveBeenCalledWith('l1');
  });
});
