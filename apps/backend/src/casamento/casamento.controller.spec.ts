import { CasamentoController } from './casamento.controller';
import { CasamentoService } from './casamento.service';

describe('CasamentoController', () => {
  let casamento: Partial<Record<keyof CasamentoService, jest.Mock>>;
  let controller: CasamentoController;

  beforeEach(() => {
    casamento = {
      executar: jest.fn().mockResolvedValue({ lotesCriados: ['l1'], descartadosPorCapacidade: 0 }),
    };
    controller = new CasamentoController(casamento as unknown as CasamentoService);
  });

  it('executar delega ao service', async () => {
    await expect(controller.executar()).resolves.toEqual({ lotesCriados: ['l1'], descartadosPorCapacidade: 0 });
    expect(casamento.executar).toHaveBeenCalled();
  });
});
