import { PedidosController } from './pedidos.controller';
import { AdesaoService } from './adesao.service';

describe('PedidosController', () => {
  let adesao: Partial<Record<keyof AdesaoService, jest.Mock>>;
  let controller: PedidosController;

  beforeEach(() => {
    adesao = {
      meusPedidos: jest.fn().mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 }),
    };
    controller = new PedidosController(adesao as unknown as AdesaoService);
  });

  it('listar delega ao service com a query de paginacao', async () => {
    const query = { page: 1, pageSize: 20 };
    await controller.listar(query);
    expect(adesao.meusPedidos).toHaveBeenCalledWith(query);
  });
});
