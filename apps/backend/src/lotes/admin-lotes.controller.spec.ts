import { AdminLotesController } from './admin-lotes.controller';
import { AdminLotesService } from './admin-lotes.service';

describe('AdminLotesController', () => {
  let adminLotes: Partial<Record<keyof AdminLotesService, jest.Mock>>;
  let controller: AdminLotesController;

  beforeEach(() => {
    adminLotes = { breakdown: jest.fn().mockResolvedValue({ loteId: 'l1' }) };
    controller = new AdminLotesController(adminLotes as unknown as AdminLotesService);
  });

  it('breakdown delega ao service', async () => {
    await controller.breakdown('l1');
    expect(adminLotes.breakdown).toHaveBeenCalledWith('l1');
  });
});
