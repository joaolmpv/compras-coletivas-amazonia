import { AdesaoController } from './adesao.controller';
import { AdesaoService } from './adesao.service';
import type { Principal } from '../common/principal';

describe('AdesaoController', () => {
  let adesao: Partial<Record<keyof AdesaoService, jest.Mock>>;
  let controller: AdesaoController;
  const principal: Principal = { sub: 'u1', role: 'COMPRADOR', perfilId: 'c1' };

  beforeEach(() => {
    adesao = {
      aderir: jest.fn().mockResolvedValue({ id: 'pl1' }),
      breakdown: jest.fn().mockResolvedValue({ loteId: 'l1' }),
      meuPagamento: jest.fn().mockResolvedValue({ id: 'pg1' }),
    };
    controller = new AdesaoController(adesao as unknown as AdesaoService);
  });

  it('aderir delega ao service com o compradorId e o atorId (sub) do principal', async () => {
    await controller.aderir('l1', principal, { quantidade: 10 });
    expect(adesao.aderir).toHaveBeenCalledWith('c1', 'l1', { quantidade: 10 }, 'u1');
  });

  it('breakdown delega ao service com o compradorId do principal', async () => {
    await controller.breakdown('l1', principal);
    expect(adesao.breakdown).toHaveBeenCalledWith('c1', 'l1');
  });

  it('meuPagamento delega ao service (sem precisar do principal -- a funcao SQL ja filtra pela sessao)', async () => {
    await controller.meuPagamento('l1');
    expect(adesao.meuPagamento).toHaveBeenCalledWith('l1');
  });
});
