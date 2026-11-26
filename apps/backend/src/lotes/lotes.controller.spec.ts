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
});
