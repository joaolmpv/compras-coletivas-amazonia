import { AdesaoService } from './adesao.service';
import { DbContextService } from '../common/db-context.service';
import { Prisma } from '@prisma/client';

function buildTxMock() {
  return {
    lote: { findUnique: jest.fn(), findMany: jest.fn(), count: jest.fn() },
    pedidoLote: { create: jest.fn(), findMany: jest.fn(), count: jest.fn() },
    $queryRaw: jest.fn(),
    $executeRawUnsafe: jest.fn(),
    $executeRaw: jest.fn(),
  };
}

function p2025() {
  return new Prisma.PrismaClientKnownRequestError('nao encontrado', { code: 'P2025', clientVersion: '6.19.3' });
}

function p2002() {
  return new Prisma.PrismaClientKnownRequestError('unique violation', { code: 'P2002', clientVersion: '6.19.3' });
}

function loteNaoAberto() {
  return new Prisma.PrismaClientUnknownRequestError(
    'adesao (PedidoLote) so e permitida em lote ABERTO (status atual: CANCELADO)',
    { clientVersion: '6.19.3' },
  );
}

describe('AdesaoService', () => {
  let tx: ReturnType<typeof buildTxMock>;
  let auditoria: { registrar: jest.Mock };
  let service: AdesaoService;

  beforeEach(() => {
    tx = buildTxMock();
    const dbContext = new DbContextService();
    dbContext.tx = tx as never;
    auditoria = { registrar: jest.fn().mockResolvedValue(undefined) };
    service = new AdesaoService(dbContext, auditoria as never);
  });

  describe('aderir', () => {
    it('cria o PedidoLote quando o lote esta ABERTO', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'ABERTO' });
      tx.pedidoLote.create.mockResolvedValue({ id: 'pl1', loteId: 'l1', compradorId: 'c1', quantidade: 10 });

      const resultado = await service.aderir('c1', 'l1', { quantidade: 10 }, 'usr-1');

      expect(resultado).toEqual({ id: 'pl1', loteId: 'l1', compradorId: 'c1', quantidade: 10 });
      expect(tx.pedidoLote.create).toHaveBeenCalledWith({
        data: { loteId: 'l1', compradorId: 'c1', quantidade: 10 },
      });
      // docs/e4-concorrencia.md -- trava advisory por loteId ANTES de ler
      // o status, serializando contra LotesService.fechar concorrente.
      expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
      // E6 -- so app_service tem EXECUTE em fn_registrar_auditoria.
      expect(tx.$executeRawUnsafe).toHaveBeenCalledWith('SET LOCAL ROLE app_service');
      expect(auditoria.registrar).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ entidade: 'PedidoLote', entidadeId: 'pl1', acao: 'CRIAR', atorId: 'usr-1' }),
      );
    });

    it('rejeita com RECURSO_NAO_ENCONTRADO quando o lote nao existe', async () => {
      tx.lote.findUnique.mockResolvedValue(null);
      await expect(service.aderir('c1', 'l-inexistente', { quantidade: 10 }, 'usr-1')).rejects.toMatchObject({
        code: 'RECURSO_NAO_ENCONTRADO',
      });
      expect(tx.pedidoLote.create).not.toHaveBeenCalled();
    });

    it('rejeita com LOTE_JA_FECHADO (sem nem tentar o INSERT) quando o lote nao esta ABERTO', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'CANDIDATO' });
      await expect(service.aderir('c1', 'l1', { quantidade: 10 }, 'usr-1')).rejects.toMatchObject({
        code: 'LOTE_JA_FECHADO',
      });
      expect(tx.pedidoLote.create).not.toHaveBeenCalled();
    });

    it('mapeia P2025 do INSERT (corrida) para RECURSO_NAO_ENCONTRADO', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'ABERTO' });
      tx.pedidoLote.create.mockRejectedValue(p2025());
      await expect(service.aderir('c1', 'l1', { quantidade: 10 }, 'usr-1')).rejects.toMatchObject({
        code: 'RECURSO_NAO_ENCONTRADO',
      });
    });

    it('mapeia P2002 (unique loteId+compradorId) para COMPRADOR_JA_ADERIU', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'ABERTO' });
      tx.pedidoLote.create.mockRejectedValue(p2002());
      await expect(service.aderir('c1', 'l1', { quantidade: 10 }, 'usr-1')).rejects.toMatchObject({
        code: 'COMPRADOR_JA_ADERIU',
      });
    });

    it('mapeia rejeicao do trigger (corrida: lote fechou entre o check e o insert) para LOTE_JA_FECHADO', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'ABERTO' });
      tx.pedidoLote.create.mockRejectedValue(loteNaoAberto());
      await expect(service.aderir('c1', 'l1', { quantidade: 10 }, 'usr-1')).rejects.toMatchObject({
        code: 'LOTE_JA_FECHADO',
      });
    });

    it('propaga erros que nao sao mapeados', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'ABERTO' });
      tx.pedidoLote.create.mockRejectedValue(new Error('boom'));
      await expect(service.aderir('c1', 'l1', { quantidade: 10 }, 'usr-1')).rejects.toThrow('boom');
    });
  });

  describe('breakdown', () => {
    it('separa a propria linha (identificada) das demais (anonimizadas)', async () => {
      tx.$queryRaw.mockResolvedValue([
        { comprador_id: 'c1', quantidade: 10, volume_m3: 2, cost_share: 50 },
        { comprador_id: null, quantidade: 5, volume_m3: 1, cost_share: 25 },
      ]);
      tx.lote.findUnique.mockResolvedValue({ status: 'ABERTO', totalCost: 75 });

      const resultado = await service.breakdown('c1', 'l1');

      expect(resultado).toEqual({
        loteId: 'l1',
        status: 'ABERTO',
        totalCost: 75,
        minhaLinha: { quantidade: 10, volumeM3: 2, costShare: 50 },
        outrosParticipantes: [{ quantidade: 5, volumeM3: 1, costShare: 25 }],
      });
    });

    it('rejeita com RECURSO_NAO_ENCONTRADO quando fn_breakdown_lote nao devolve linhas (lote inexistente ou comprador nao participa)', async () => {
      tx.$queryRaw.mockResolvedValue([]);
      await expect(service.breakdown('c1', 'l-de-outro-comprador')).rejects.toMatchObject({
        code: 'RECURSO_NAO_ENCONTRADO',
      });
    });
  });

  describe('listarDisponiveis', () => {
    it('filtra por status ABERTO e pagina sem exigir identidade (RLS ja restringe o catalogo de leitura)', async () => {
      const lote = { id: 'l1', status: 'ABERTO', produto: { name: 'Produto X' }, hub: { name: 'Hub X' } };
      tx.lote.findMany.mockResolvedValue([lote]);
      tx.lote.count.mockResolvedValue(1);

      const resultado = await service.listarDisponiveis({ page: 1, pageSize: 20 });

      expect(resultado).toEqual({ items: [lote], page: 1, pageSize: 20, total: 1 });
      expect(tx.lote.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { status: 'ABERTO' }, skip: 0, take: 20 }),
      );
      expect(tx.lote.count).toHaveBeenCalledWith({ where: { status: 'ABERTO' } });
    });
  });

  describe('meusPedidos', () => {
    it('pagina os PedidoLote (RLS pedidolote_own ja restringe ao proprio comprador)', async () => {
      const pedido = { id: 'pl1', quantidade: 10, lote: { status: 'ABERTO', totalCost: 90 } };
      tx.pedidoLote.findMany.mockResolvedValue([pedido]);
      tx.pedidoLote.count.mockResolvedValue(1);

      const resultado = await service.meusPedidos({ page: 1, pageSize: 20 });

      expect(resultado).toEqual({ items: [pedido], page: 1, pageSize: 20, total: 1 });
      expect(tx.pedidoLote.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 0,
          take: 20,
          orderBy: { id: 'desc' },
          include: expect.objectContaining({
            avaliacao: { select: { id: true } },
            lote: expect.objectContaining({ select: expect.objectContaining({ motivoCancelamento: true }) }),
          }),
        }),
      );
    });
  });

  describe('meuPagamento', () => {
    it('devolve a linha quando fn_pagamento_comprador encontra o pagamento', async () => {
      const pagamento = {
        id: 'pg1',
        status: 'RETIDO',
        valor: 50,
        gatewayRef: null,
        createdAt: new Date('2026-01-01'),
        updatedAt: new Date('2026-01-01'),
      };
      tx.$queryRaw.mockResolvedValue([pagamento]);
      await expect(service.meuPagamento('l1')).resolves.toEqual(pagamento);
    });

    it('rejeita com RECURSO_NAO_ENCONTRADO quando fn_pagamento_comprador nao devolve linhas (lote inexistente, comprador nao participa, ou ainda sem Pagamento)', async () => {
      tx.$queryRaw.mockResolvedValue([]);
      await expect(service.meuPagamento('l1')).rejects.toMatchObject({
        code: 'RECURSO_NAO_ENCONTRADO',
      });
    });
  });
});
