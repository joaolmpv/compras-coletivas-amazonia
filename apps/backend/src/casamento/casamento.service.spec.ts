import { CasamentoService } from './casamento.service';
import { PrismaService } from '../prisma/prisma.service';
import { PERECIVEL_JANELA_DIAS, REPUTACAO_PREFERENCIAL_MINIMA } from './casamento.constants';

function buildTxMock() {
  return {
    $executeRawUnsafe: jest.fn(),
    disponibilidadeFornecedor: { findMany: jest.fn() },
    intencaoCompra: { findMany: jest.fn(), updateMany: jest.fn() },
    hubLogistico: { findMany: jest.fn() },
    lote: { create: jest.fn() },
    documentoSimulado: { create: jest.fn() },
  };
}

function disponibilidade(overrides: Record<string, unknown> = {}) {
  return {
    id: 'disp1',
    produtoId: 'p1',
    fornecedorId: 'f1',
    hubId: 'h1',
    quantidadeMinima: 10,
    quantidadeMaxima: 100,
    vigenciaFim: null,
    produto: { categoria: 'GERAL', volumePorUnidadeM3: 0.1 },
    fornecedor: { id: 'f1', reputationScore: null },
    ...overrides,
  };
}

function intencao(overrides: Record<string, unknown> = {}) {
  return {
    id: 'i1',
    produtoId: 'p1',
    hubId: 'h1',
    quantidade: 10,
    status: 'ATIVA',
    createdAt: new Date(),
    ...overrides,
  };
}

describe('CasamentoService', () => {
  let tx: ReturnType<typeof buildTxMock>;
  let prisma: { $transaction: jest.Mock };
  let auditoria: { registrar: jest.Mock };
  let eventos: { emitir: jest.Mock };
  let service: CasamentoService;

  beforeEach(() => {
    tx = buildTxMock();
    prisma = { $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(tx)) };
    auditoria = { registrar: jest.fn().mockResolvedValue(undefined) };
    eventos = { emitir: jest.fn() };
    service = new CasamentoService(prisma as unknown as PrismaService, auditoria as never, eventos as never);
    tx.lote.create.mockImplementation(({ data }: { data: { produtoId: string } }) =>
      Promise.resolve({ id: `lote-${data.produtoId}`, ...data }),
    );
    tx.hubLogistico.findMany.mockResolvedValue([{ id: 'h1', capacityM3: 1000 }]);
  });

  it('match perfeito: soma >= quantidadeMinima -- cria Lote CANDIDATO e marca intencoes CASADA', async () => {
    tx.disponibilidadeFornecedor.findMany.mockResolvedValue([disponibilidade()]);
    tx.intencaoCompra.findMany.mockResolvedValue([
      intencao({ id: 'i1', quantidade: 6 }),
      intencao({ id: 'i2', quantidade: 5 }),
    ]);

    const resultado = await service.executar();

    expect(resultado.lotesCriados).toHaveLength(1);
    expect(tx.lote.create).toHaveBeenCalledWith({
      data: {
        produtoId: 'p1',
        fornecedorId: 'f1',
        hubId: 'h1',
        status: 'CANDIDATO',
        totalQuantidade: 11,
        documentacaoSimulada: false,
      },
    });
    expect(tx.intencaoCompra.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['i1', 'i2'] } },
      data: { status: 'CASADA', loteId: 'lote-p1' },
    });
    // E6 -- atorId null: job automatico, nunca uma identidade de usuario.
    expect(auditoria.registrar).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ entidade: 'Lote', entidadeId: 'lote-p1', acao: 'CRIAR', atorId: null }),
    );
    // E7 (SSE) -- SO o fornecedor nesse momento (CANDIDATO ainda precisa
    // de confirmacao); o comprador so e avisado quando vira ABERTO
    // (LotesService.confirmar).
    expect(eventos.emitir).toHaveBeenCalledWith(
      expect.objectContaining({ loteId: 'lote-p1', status: 'CANDIDATO', compradorIds: [], fornecedorId: 'f1' }),
    );
  });

  it('match parcial: soma < quantidadeMinima -- nao cria lote', async () => {
    tx.disponibilidadeFornecedor.findMany.mockResolvedValue([disponibilidade({ quantidadeMinima: 50 })]);
    tx.intencaoCompra.findMany.mockResolvedValue([intencao({ quantidade: 10 })]);

    const resultado = await service.executar();

    expect(resultado.lotesCriados).toHaveLength(0);
    expect(tx.lote.create).not.toHaveBeenCalled();
    expect(tx.intencaoCompra.updateMany).not.toHaveBeenCalled();
  });

  it('sem match: nenhuma intencao ativa pro produto/hub -- nao cria lote', async () => {
    tx.disponibilidadeFornecedor.findMany.mockResolvedValue([disponibilidade()]);
    tx.intencaoCompra.findMany.mockResolvedValue([]);

    const resultado = await service.executar();

    expect(resultado.lotesCriados).toHaveLength(0);
    expect(tx.lote.create).not.toHaveBeenCalled();
  });

  it('PERECIVEL: filtra a busca de intencoes pela janela de dias configurada', async () => {
    tx.disponibilidadeFornecedor.findMany.mockResolvedValue([
      disponibilidade({ produto: { categoria: 'PERECIVEL', volumePorUnidadeM3: 0.1 } }),
    ]);
    tx.intencaoCompra.findMany.mockResolvedValue([intencao({ quantidade: 10 })]);

    await service.executar();

    const chamada = tx.intencaoCompra.findMany.mock.calls[0][0] as {
      where: { createdAt?: { gte: Date } };
    };
    expect(chamada.where.createdAt).toBeDefined();
    const esperado = new Date(Date.now() - PERECIVEL_JANELA_DIAS * 86_400_000);
    const diff = Math.abs((chamada.where.createdAt as { gte: Date }).gte.getTime() - esperado.getTime());
    expect(diff).toBeLessThan(5000);
  });

  it('SENSIVEL: cria o lote com documentacaoSimulada=true e gera o DocumentoSimulado', async () => {
    tx.disponibilidadeFornecedor.findMany.mockResolvedValue([
      disponibilidade({ produto: { categoria: 'SENSIVEL', volumePorUnidadeM3: 0.1 } }),
    ]);
    tx.intencaoCompra.findMany.mockResolvedValue([intencao({ quantidade: 15 })]);

    await service.executar();

    expect(tx.lote.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ documentacaoSimulada: true }) }),
    );
    expect(tx.documentoSimulado.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ loteId: 'lote-p1' }) }),
    );
  });

  it('GERAL/PERECIVEL/ALTO_VALOR (nao SENSIVEL): nao gera DocumentoSimulado', async () => {
    tx.disponibilidadeFornecedor.findMany.mockResolvedValue([disponibilidade()]);
    tx.intencaoCompra.findMany.mockResolvedValue([intencao({ quantidade: 10 })]);

    await service.executar();

    expect(tx.documentoSimulado.create).not.toHaveBeenCalled();
  });

  it('ALTO_VALOR: rejeita quando a soma nao bate o DOBRO da quantidadeMinima declarada', async () => {
    tx.disponibilidadeFornecedor.findMany.mockResolvedValue([
      disponibilidade({ quantidadeMinima: 10, produto: { categoria: 'ALTO_VALOR', volumePorUnidadeM3: 0.1 } }),
    ]);
    tx.intencaoCompra.findMany.mockResolvedValue([intencao({ quantidade: 15 })]); // > 10, mas < 20

    const resultado = await service.executar();

    expect(resultado.lotesCriados).toHaveLength(0);
  });

  it('ALTO_VALOR: aceita quando a soma bate o dobro da quantidadeMinima', async () => {
    tx.disponibilidadeFornecedor.findMany.mockResolvedValue([
      disponibilidade({ quantidadeMinima: 10, produto: { categoria: 'ALTO_VALOR', volumePorUnidadeM3: 0.1 } }),
    ]);
    tx.intencaoCompra.findMany.mockResolvedValue([intencao({ quantidade: 20 })]);

    const resultado = await service.executar();

    expect(resultado.lotesCriados).toHaveLength(1);
  });

  it('capacidade do hub: dois candidatos no mesmo hub -- so o que cabe e aceito, o outro fica pra proxima rodada', async () => {
    tx.disponibilidadeFornecedor.findMany.mockResolvedValue([
      disponibilidade({ id: 'd1', produtoId: 'p1', fornecedorId: 'f1' }),
      disponibilidade({ id: 'd2', produtoId: 'p2', fornecedorId: 'f2' }),
    ]);
    tx.intencaoCompra.findMany.mockImplementation(({ where }: { where: { produtoId: string } }) =>
      Promise.resolve(
        where.produtoId === 'p1'
          ? [intencao({ id: 'i1', produtoId: 'p1', quantidade: 600 })]
          : [intencao({ id: 'i2', produtoId: 'p2', quantidade: 600 })],
      ),
    );
    // volumeM3 de cada candidato = 600 * 0.1 = 60 -- capacidade 100 so cabe 1.
    tx.hubLogistico.findMany.mockResolvedValue([{ id: 'h1', capacityM3: 100 }]);

    const resultado = await service.executar();

    expect(resultado.lotesCriados).toHaveLength(1);
    expect(resultado.descartadosPorCapacidade).toBe(1);
    // intencao do candidato descartado NAO deve ser marcada CASADA.
    expect(tx.intencaoCompra.updateMany).toHaveBeenCalledTimes(1);
  });

  it('desempate por reputacao: fornecedor com reputacao >= limiar entra primeiro quando a capacidade nao cabe os dois', async () => {
    tx.disponibilidadeFornecedor.findMany.mockResolvedValue([
      disponibilidade({
        id: 'd1',
        produtoId: 'p1',
        fornecedorId: 'f1',
        fornecedor: { id: 'f1', reputationScore: 2 },
      }),
      disponibilidade({
        id: 'd2',
        produtoId: 'p2',
        fornecedorId: 'f2',
        fornecedor: { id: 'f2', reputationScore: REPUTACAO_PREFERENCIAL_MINIMA },
      }),
    ]);
    tx.intencaoCompra.findMany.mockImplementation(({ where }: { where: { produtoId: string } }) =>
      Promise.resolve(
        where.produtoId === 'p1'
          ? [intencao({ id: 'i1', produtoId: 'p1', quantidade: 600 })]
          : [intencao({ id: 'i2', produtoId: 'p2', quantidade: 600 })],
      ),
    );
    tx.hubLogistico.findMany.mockResolvedValue([{ id: 'h1', capacityM3: 100 }]);

    await service.executar();

    expect(tx.lote.create).toHaveBeenCalledTimes(1);
    expect(tx.lote.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ fornecedorId: 'f2' }) }),
    );
  });

  it('desempate por desperdicio: reputacao igual -- quem fica mais perto (por cima) da quantidadeMinima entra primeiro', async () => {
    tx.disponibilidadeFornecedor.findMany.mockResolvedValue([
      disponibilidade({ id: 'd1', produtoId: 'p1', fornecedorId: 'f1', quantidadeMinima: 10 }),
      disponibilidade({ id: 'd2', produtoId: 'p2', fornecedorId: 'f2', quantidadeMinima: 10 }),
    ]);
    tx.intencaoCompra.findMany.mockImplementation(({ where }: { where: { produtoId: string } }) =>
      Promise.resolve(
        where.produtoId === 'p1'
          ? [intencao({ id: 'i1', produtoId: 'p1', quantidade: 900 })] // desperdicio grande
          : [intencao({ id: 'i2', produtoId: 'p2', quantidade: 100 })], // desperdicio pequeno
      ),
    );
    // volumeM3: p1 = 900*0.1=90, p2 = 100*0.1=10 -- capacidade 50 so cabe p2.
    tx.hubLogistico.findMany.mockResolvedValue([{ id: 'h1', capacityM3: 50 }]);

    const resultado = await service.executar();

    expect(resultado.lotesCriados).toHaveLength(1);
    expect(tx.lote.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ fornecedorId: 'f2' }) }),
    );
  });

  it('SET LOCAL ROLE app_service e executado na transacao propria do job', async () => {
    tx.disponibilidadeFornecedor.findMany.mockResolvedValue([]);
    await service.executar();
    expect(tx.$executeRawUnsafe).toHaveBeenCalledWith('SET LOCAL ROLE app_service');
  });

  describe('executarAgendado', () => {
    it('chama executar()', async () => {
      const spy = jest
        .spyOn(service, 'executar')
        .mockResolvedValue({ lotesCriados: [], descartadosPorCapacidade: 0 });

      await service.executarAgendado();

      expect(spy).toHaveBeenCalled();
    });
  });
});
