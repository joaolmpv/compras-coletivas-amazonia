import { calcularMetricas } from './metricas.service';

function buildPrismaMock() {
  return {
    lote: { findMany: jest.fn() },
    disponibilidadeFornecedor: { findFirst: jest.fn() },
  };
}

function lote(overrides: Record<string, unknown> = {}) {
  return {
    status: 'ENTREGUE',
    motivoCancelamento: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    dispatchDate: new Date('2026-12-03T00:00:00Z'),
    produtoId: 'p1',
    hubId: 'h1',
    ...overrides,
  };
}

describe('calcularMetricas', () => {
  let prisma: ReturnType<typeof buildPrismaMock>;

  beforeEach(() => {
    prisma = buildPrismaMock();
  });

  it('devolve 0.5 (sem dados) em todas as metricas quando o fornecedor nao tem nenhum lote', async () => {
    prisma.lote.findMany.mockResolvedValue([]);
    const resultado = await calcularMetricas(prisma as never, 'f1');
    expect(resultado).toEqual({
      taxaEntrega: 0.5,
      indiceNaoCancelamento: 0.5,
      pontualidadeDespacho: 0.5,
      taxaResposta: 0.5,
    });
  });

  it('taxaEntrega: proporcao de lotes ENTREGUE sobre o total', async () => {
    prisma.lote.findMany.mockResolvedValue([
      lote({ status: 'ENTREGUE' }),
      lote({ status: 'ENTREGUE' }),
      lote({ status: 'CANDIDATO', dispatchDate: null }),
      lote({ status: 'CANCELADO', motivoCancelamento: 'FORNECEDOR_RECUSOU', dispatchDate: null }),
    ]);
    prisma.disponibilidadeFornecedor.findFirst.mockResolvedValue({ prazoMaximoEsperaDias: 7 });

    const resultado = await calcularMetricas(prisma as never, 'f1');
    expect(resultado.taxaEntrega).toBe(0.5); // 2/4
  });

  it('indiceNaoCancelamento: so conta FORNECEDOR_RECUSOU/FORNECEDOR_NAO_DESPACHOU, nao DEMANDA_INSUFICIENTE', async () => {
    prisma.lote.findMany.mockResolvedValue([
      lote({ status: 'CANCELADO', motivoCancelamento: 'FORNECEDOR_RECUSOU', dispatchDate: null }),
      lote({ status: 'CANCELADO', motivoCancelamento: 'DEMANDA_INSUFICIENTE', dispatchDate: null }),
      lote({ status: 'ENTREGUE' }),
      lote({ status: 'ENTREGUE' }),
    ]);
    prisma.disponibilidadeFornecedor.findFirst.mockResolvedValue({ prazoMaximoEsperaDias: 7 });

    const resultado = await calcularMetricas(prisma as never, 'f1');
    // so 1 dos 4 e atribuivel ao fornecedor -> 1 - 1/4 = 0.75
    expect(resultado.indiceNaoCancelamento).toBe(0.75);
  });

  it('pontualidadeDespacho: 0.5 (sem dados) quando nenhum lote tem dispatchDate', async () => {
    prisma.lote.findMany.mockResolvedValue([lote({ status: 'CANDIDATO', dispatchDate: null })]);
    const resultado = await calcularMetricas(prisma as never, 'f1');
    expect(resultado.pontualidadeDespacho).toBe(0.5);
  });

  it('pontualidadeDespacho: compara (dispatchDate - createdAt) contra prazoMaximoEsperaDias da disponibilidade vigente', async () => {
    prisma.lote.findMany.mockResolvedValue([
      lote({ createdAt: new Date('2026-01-01'), dispatchDate: new Date('2026-01-03') }), // 2 dias -- dentro
      lote({ createdAt: new Date('2026-01-01'), dispatchDate: new Date('2026-01-10') }), // 9 dias -- fora
    ]);
    prisma.disponibilidadeFornecedor.findFirst.mockResolvedValue({ prazoMaximoEsperaDias: 7 });

    const resultado = await calcularMetricas(prisma as never, 'f1');
    expect(resultado.pontualidadeDespacho).toBe(0.5); // 1 de 2 dentro do prazo
  });

  it('pontualidadeDespacho: sem disponibilidade vigente encontrada, nao penaliza (conta como dentro do prazo)', async () => {
    prisma.lote.findMany.mockResolvedValue([lote()]);
    prisma.disponibilidadeFornecedor.findFirst.mockResolvedValue(null);

    const resultado = await calcularMetricas(prisma as never, 'f1');
    expect(resultado.pontualidadeDespacho).toBe(1);
  });

  it('taxaResposta: exclui lotes ainda CANDIDATO (sem resposta)', async () => {
    prisma.lote.findMany.mockResolvedValue([
      lote({ status: 'CANDIDATO', dispatchDate: null }),
      lote({ status: 'CANDIDATO', dispatchDate: null }),
      lote({ status: 'ABERTO', dispatchDate: null }),
      lote({ status: 'ENTREGUE' }),
    ]);
    prisma.disponibilidadeFornecedor.findFirst.mockResolvedValue({ prazoMaximoEsperaDias: 7 });

    const resultado = await calcularMetricas(prisma as never, 'f1');
    expect(resultado.taxaResposta).toBe(0.5); // 2 de 4 ja responderam (ABERTO + ENTREGUE)
  });
});
