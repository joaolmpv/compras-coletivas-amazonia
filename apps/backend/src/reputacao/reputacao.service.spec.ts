const calcularMetricasMock = jest.fn();
const analisarSentimentoMock = jest.fn();

jest.mock('./metricas.service', () => ({ calcularMetricas: calcularMetricasMock }));
jest.mock('./sentimento.service', () => ({ analisarSentimento: analisarSentimentoMock }));

import { calcularReputacao } from './reputacao.service';
import type { PrismaClient } from '@prisma/client';

function buildTxMock() {
  return {
    $executeRawUnsafe: jest.fn(),
    avaliacao: { findMany: jest.fn(), update: jest.fn() },
    fornecedor: { update: jest.fn() },
  };
}

describe('calcularReputacao', () => {
  let tx: ReturnType<typeof buildTxMock>;
  let prisma: { $transaction: jest.Mock };

  beforeEach(() => {
    tx = buildTxMock();
    prisma = { $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(tx)) };
    calcularMetricasMock.mockReset();
    analisarSentimentoMock.mockReset();
  });

  it('abre a transacao como app_service (SET LOCAL ROLE)', async () => {
    calcularMetricasMock.mockResolvedValue({
      taxaEntrega: 1,
      indiceNaoCancelamento: 1,
      pontualidadeDespacho: 1,
      taxaResposta: 1,
    });
    tx.avaliacao.findMany.mockResolvedValue([]);

    await calcularReputacao('f1', prisma as unknown as PrismaClient);

    expect(tx.$executeRawUnsafe).toHaveBeenCalledWith('SET LOCAL ROLE app_service');
  });

  it('calcula o score ponderado (30/20/20/15/15) e grava em Fornecedor.reputationScore', async () => {
    calcularMetricasMock.mockResolvedValue({
      taxaEntrega: 1,
      indiceNaoCancelamento: 1,
      pontualidadeDespacho: 1,
      taxaResposta: 1,
    });
    tx.avaliacao.findMany.mockResolvedValue([{ id: 'a1', comment: 'bom' }]);
    analisarSentimentoMock.mockResolvedValue(1); // sentimento maximo tambem

    await calcularReputacao('f1', prisma as unknown as PrismaClient);

    // todas as metricas + sentimento = 1 -> score = soma dos pesos = 1
    expect(tx.fornecedor.update).toHaveBeenCalledWith({ where: { id: 'f1' }, data: { reputationScore: 1 } });
  });

  it('avaliacao sem comentario usa 0.5 (neutro) sem chamar analisarSentimento', async () => {
    calcularMetricasMock.mockResolvedValue({
      taxaEntrega: 0,
      indiceNaoCancelamento: 0,
      pontualidadeDespacho: 0,
      taxaResposta: 0,
    });
    tx.avaliacao.findMany.mockResolvedValue([{ id: 'a1', comment: null }]);

    await calcularReputacao('f1', prisma as unknown as PrismaClient);

    expect(analisarSentimentoMock).not.toHaveBeenCalled();
    // so o sentimento (0.5 * 0.15 = 0.075) conta -- resto das metricas e 0
    expect(tx.fornecedor.update).toHaveBeenCalledWith({
      where: { id: 'f1' },
      data: { reputationScore: expect.closeTo(0.075, 5) },
    });
  });

  it('grava sentimentScore em cada Avaliacao analisada', async () => {
    calcularMetricasMock.mockResolvedValue({
      taxaEntrega: 0.5,
      indiceNaoCancelamento: 0.5,
      pontualidadeDespacho: 0.5,
      taxaResposta: 0.5,
    });
    tx.avaliacao.findMany.mockResolvedValue([
      { id: 'a1', comment: 'bom' },
      { id: 'a2', comment: 'ruim' },
    ]);
    analisarSentimentoMock.mockResolvedValueOnce(1).mockResolvedValueOnce(0);

    await calcularReputacao('f1', prisma as unknown as PrismaClient);

    expect(tx.avaliacao.update).toHaveBeenCalledWith({ where: { id: 'a1' }, data: { sentimentScore: 1 } });
    expect(tx.avaliacao.update).toHaveBeenCalledWith({ where: { id: 'a2' }, data: { sentimentScore: 0 } });
  });

  it('sem nenhuma avaliacao, media de sentimento e 0.5 (neutro)', async () => {
    calcularMetricasMock.mockResolvedValue({
      taxaEntrega: 0,
      indiceNaoCancelamento: 0,
      pontualidadeDespacho: 0,
      taxaResposta: 0,
    });
    tx.avaliacao.findMany.mockResolvedValue([]);

    await calcularReputacao('f1', prisma as unknown as PrismaClient);

    expect(tx.fornecedor.update).toHaveBeenCalledWith({
      where: { id: 'f1' },
      data: { reputationScore: expect.closeTo(0.075, 5) }, // 0.15 * 0.5
    });
  });
});
