import { IntencoesController } from './intencoes.controller';
import { IntencoesService } from './intencoes.service';

describe('IntencoesController', () => {
  let intencoes: Partial<Record<keyof IntencoesService, jest.Mock>>;
  let controller: IntencoesController;

  beforeEach(() => {
    intencoes = {
      listar: jest.fn().mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 }),
      buscarPorId: jest.fn().mockResolvedValue({ id: 'i1' }),
      criar: jest.fn().mockResolvedValue({ id: 'i1' }),
      cancelar: jest.fn().mockResolvedValue(undefined),
    };
    controller = new IntencoesController(intencoes as unknown as IntencoesService);
  });

  it('listar delega ao service com a query', async () => {
    const query = { page: 1, pageSize: 20 };
    await controller.listar(query);
    expect(intencoes.listar).toHaveBeenCalledWith(query);
  });

  it('buscarPorId delega ao service', async () => {
    await expect(controller.buscarPorId('i1')).resolves.toEqual({ id: 'i1' });
  });

  it('criar usa o perfilId do principal (compradorId), nao um campo do payload', async () => {
    const principal = { sub: 'u1', role: 'COMPRADOR' as const, perfilId: 'c1' };
    const dto = { produtoId: 'p1', hubId: 'h1', quantidade: 10, vigenciaFim: new Date('2027-01-01') };
    await controller.criar(principal, dto);
    expect(intencoes.criar).toHaveBeenCalledWith('c1', dto);
  });

  it('cancelar delega ao service', async () => {
    await controller.cancelar('i1');
    expect(intencoes.cancelar).toHaveBeenCalledWith('i1');
  });
});
