const calcularReputacaoMock = jest.fn().mockResolvedValue(undefined);

jest.mock('./reputacao.service', () => ({ calcularReputacao: calcularReputacaoMock }));

import { ReputacaoService } from './reputacao.module';
import type { PrismaService } from '../prisma/prisma.service';

describe('ReputacaoService (wrapper injetavel)', () => {
  it('delega pra calcularReputacao passando o PrismaService injetado', async () => {
    const prisma = { marcador: 'prisma-da-app' };
    const service = new ReputacaoService(prisma as unknown as PrismaService);

    await service.calcularReputacao('f1');

    expect(calcularReputacaoMock).toHaveBeenCalledWith('f1', prisma);
  });
});
