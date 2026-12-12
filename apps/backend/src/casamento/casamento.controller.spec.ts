import type { Prisma } from '@prisma/client';
import { CasamentoController } from './casamento.controller';
import { CasamentoService } from './casamento.service';
import { DbContextService } from '../common/db-context.service';

describe('CasamentoController', () => {
  let casamento: Partial<Record<keyof CasamentoService, jest.Mock>>;
  let dbContext: Partial<Record<keyof DbContextService, jest.Mock>>;
  let controller: CasamentoController;
  const txFake = {} as Prisma.TransactionClient;

  beforeEach(() => {
    casamento = {
      executar: jest.fn().mockResolvedValue({ lotesCriados: ['l1'], descartadosPorCapacidade: 0 }),
    };
    dbContext = {
      getTx: jest.fn().mockReturnValue(txFake),
    };
    controller = new CasamentoController(
      casamento as unknown as CasamentoService,
      dbContext as unknown as DbContextService,
    );
  });

  it('executar delega ao service com a transacao da requisicao', async () => {
    await expect(controller.executar()).resolves.toEqual({ lotesCriados: ['l1'], descartadosPorCapacidade: 0 });
    expect(casamento.executar).toHaveBeenCalledWith(txFake);
  });
});
