import { AdminLotesController } from './admin-lotes.controller';
import { AdminLotesService } from './admin-lotes.service';

describe('AdminLotesController', () => {
  let adminLotes: Partial<Record<keyof AdminLotesService, jest.Mock>>;
  let controller: AdminLotesController;

  beforeEach(() => {
    adminLotes = {
      listar: jest.fn().mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 }),
      breakdown: jest.fn().mockResolvedValue({ loteId: 'l1' }),
      pagamentos: jest.fn().mockResolvedValue([{ id: 'pg1' }]),
      repasse: jest.fn().mockResolvedValue({ id: 'r1' }),
    };
    controller = new AdminLotesController(adminLotes as unknown as AdminLotesService);
  });

  it('listar delega ao service com a query', async () => {
    const query = { page: 1, pageSize: 20 };
    await controller.listar(query);
    expect(adminLotes.listar).toHaveBeenCalledWith(query);
  });

  it('breakdown delega ao service', async () => {
    await controller.breakdown('l1');
    expect(adminLotes.breakdown).toHaveBeenCalledWith('l1');
  });

  it('pagamentos delega ao service', async () => {
    await controller.pagamentos('l1');
    expect(adminLotes.pagamentos).toHaveBeenCalledWith('l1');
  });

  it('repasse delega ao service', async () => {
    await controller.repasse('l1');
    expect(adminLotes.repasse).toHaveBeenCalledWith('l1');
  });
});
