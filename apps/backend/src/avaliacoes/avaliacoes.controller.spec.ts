import { AvaliacoesController } from './avaliacoes.controller';
import { AvaliacoesService } from './avaliacoes.service';
import type { Principal } from '../common/principal';

describe('AvaliacoesController', () => {
  let avaliacoes: Partial<Record<keyof AvaliacoesService, jest.Mock>>;
  let controller: AvaliacoesController;
  const principal: Principal = { sub: 'u1', role: 'COMPRADOR', perfilId: 'c1' };

  beforeEach(() => {
    avaliacoes = {
      criar: jest.fn().mockResolvedValue({ id: 'a1' }),
      listarPublicas: jest.fn().mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0, mediaRating: null }),
    };
    controller = new AvaliacoesController(avaliacoes as unknown as AvaliacoesService);
  });

  it('criar delega ao service com o compradorId do principal', async () => {
    const dto = { pedidoLoteId: 'pl1', rating: 5 as const, comment: 'otimo' };
    await controller.criar(principal, dto);
    expect(avaliacoes.criar).toHaveBeenCalledWith('c1', dto);
  });

  it('listarPublicas delega ao service com a query', async () => {
    const query = { page: 1, pageSize: 20, fornecedorId: 'f1' };
    await controller.listarPublicas(query);
    expect(avaliacoes.listarPublicas).toHaveBeenCalledWith(query);
  });
});
