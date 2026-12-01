import { LotesAbertosController } from './lotes-abertos.controller';
import { AdesaoService } from './adesao.service';

describe('LotesAbertosController', () => {
  let adesao: Partial<Record<keyof AdesaoService, jest.Mock>>;
  let controller: LotesAbertosController;

  beforeEach(() => {
    adesao = {
      listarDisponiveis: jest.fn().mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 }),
    };
    controller = new LotesAbertosController(adesao as unknown as AdesaoService);
  });

  it('listar delega ao service com a query de paginacao', async () => {
    const query = { page: 2, pageSize: 10 };
    await controller.listar(query);
    expect(adesao.listarDisponiveis).toHaveBeenCalledWith(query);
  });
});
