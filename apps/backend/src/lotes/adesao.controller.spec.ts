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
    };
    controller = new AdesaoController(adesao as unknown as AdesaoService);
  });

  it('aderir delega ao service com o compradorId do principal', async () => {
    await controller.aderir('l1', principal, { quantidade: 10 });
    expect(adesao.aderir).toHaveBeenCalledWith('c1', 'l1', { quantidade: 10 });
  });

  it('breakdown delega ao service com o compradorId do principal', async () => {
    await controller.breakdown('l1', principal);
    expect(adesao.breakdown).toHaveBeenCalledWith('c1', 'l1');
  });
});
