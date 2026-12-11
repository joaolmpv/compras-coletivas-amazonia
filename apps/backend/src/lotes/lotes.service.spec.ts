import { LotesService } from './lotes.service';
import { DbContextService } from '../common/db-context.service';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';

function buildTxMock() {
  return {
    $executeRawUnsafe: jest.fn(),
    $executeRaw: jest.fn(),
    lote: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      update: jest.fn(),
    },
    pedidoLote: {
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
    },
    intencaoCompra: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    pagamento: {
      create: jest.fn(),
      updateMany: jest.fn(),
      findMany: jest.fn(),
    },
    repasse: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
  };
}

function p2025() {
  return new Prisma.PrismaClientKnownRequestError('nao encontrado', { code: 'P2025', clientVersion: '6.19.3' });
}

function transicaoInvalida() {
  return new Prisma.PrismaClientUnknownRequestError(
    'transicao de status invalida: ABERTO -> ENTREGUE (motivo: null)',
    { clientVersion: '6.19.3' },
  );
}

describe('LotesService', () => {
  let tx: ReturnType<typeof buildTxMock>;
  let auditoria: { registrar: jest.Mock };
  let eventos: { emitir: jest.Mock };
  let service: LotesService;

  beforeEach(() => {
    tx = buildTxMock();
    const dbContext = new DbContextService();
    dbContext.tx = tx as never;
    // $transaction so chama o callback com o MESMO tx mockado -- nos
    // testes nao ha distincao real entre a transacao da requisicao
    // (app_fornecedor, via dbContext) e a independente (app_service, via
    // prisma.$transaction) que fechar/despachar/entregar/marcarNaoDespachado
    // abrem (mesmo padrao de casamento.service.spec.ts).
    const prisma = { $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(tx)) };
    auditoria = { registrar: jest.fn().mockResolvedValue(undefined) };
    eventos = { emitir: jest.fn() };
    service = new LotesService(dbContext, prisma as unknown as PrismaService, auditoria as never, eventos as never);
  });

  describe('listar', () => {
    it('filtra por status quando informado (identidade e so RLS, nao o WHERE)', async () => {
      tx.lote.findMany.mockResolvedValue([{ id: 'l1' }]);
      tx.lote.count.mockResolvedValue(1);

      const resultado = await service.listar({ page: 1, pageSize: 20, status: 'CANDIDATO' });

      expect(resultado).toEqual({ items: [{ id: 'l1' }], page: 1, pageSize: 20, total: 1 });
      expect(tx.lote.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { status: 'CANDIDATO' } }));
    });

    it('sem status nao filtra', async () => {
      tx.lote.findMany.mockResolvedValue([]);
      tx.lote.count.mockResolvedValue(0);
      await service.listar({ page: 1, pageSize: 20 });
      expect(tx.lote.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {} }));
    });
  });

  describe('buscarPorId', () => {
    it('lanca RECURSO_NAO_ENCONTRADO quando a RLS esconde a linha (retorna null)', async () => {
      tx.lote.findUnique.mockResolvedValue(null);
      await expect(service.buscarPorId('l-de-outro-fornecedor')).rejects.toMatchObject({
        code: 'RECURSO_NAO_ENCONTRADO',
      });
    });
  });

  describe('confirmar', () => {
    it('atualiza o status pra ABERTO quando o lote esta CANDIDATO', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'CANDIDATO' });
      tx.lote.update.mockResolvedValue({ id: 'l1', status: 'ABERTO', fornecedorId: 'f1' });
      tx.intencaoCompra.findMany.mockResolvedValue([{ compradorId: 'c1' }, { compradorId: 'c2' }]);
      const resultado = await service.confirmar('l1', 'usr-1');
      expect(resultado).toEqual({ id: 'l1', status: 'ABERTO', fornecedorId: 'f1' });
      expect(tx.lote.update).toHaveBeenCalledWith({ where: { id: 'l1' }, data: { status: 'ABERTO' } });
      // E6 -- troca pra app_service DEPOIS do update (RLS normal de
      // app_fornecedor ja rodou), so pra poder chamar fn_registrar_auditoria.
      expect(tx.$executeRawUnsafe).toHaveBeenCalledWith('SET LOCAL ROLE app_service');
      expect(auditoria.registrar).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ entidade: 'Lote', entidadeId: 'l1', acao: 'CONFIRMAR', atorId: 'usr-1' }),
      );
      // E7 (SSE) -- momento da descoberta: compradores das intencoes
      // casadas pra este lote (ainda sem PedidoLote nenhum).
      expect(tx.intencaoCompra.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { loteId: 'l1' } }),
      );
      expect(eventos.emitir).toHaveBeenCalledWith(
        expect.objectContaining({ loteId: 'l1', status: 'ABERTO', compradorIds: ['c1', 'c2'], fornecedorId: 'f1' }),
      );
    });

    it('rejeita com TRANSICAO_INVALIDA (sem nem tentar o UPDATE) quando o lote ja nao esta CANDIDATO', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'ABERTO' });
      await expect(service.confirmar('l1', 'usr-1')).rejects.toMatchObject({ code: 'TRANSICAO_INVALIDA' });
      expect(tx.lote.update).not.toHaveBeenCalled();
    });

    it('mapeia RLS escondendo a linha (ou id nao existe) para RECURSO_NAO_ENCONTRADO', async () => {
      tx.lote.findUnique.mockResolvedValue(null);
      await expect(service.confirmar('l-de-outro-fornecedor', 'usr-1')).rejects.toMatchObject({
        code: 'RECURSO_NAO_ENCONTRADO',
      });
      expect(tx.lote.update).not.toHaveBeenCalled();
    });

    it('mapeia P2025 do UPDATE (corrida: lote mudou de estado entre o check e o update) para RECURSO_NAO_ENCONTRADO', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'CANDIDATO' });
      tx.lote.update.mockRejectedValue(p2025());
      await expect(service.confirmar('l1', 'usr-1')).rejects.toMatchObject({
        code: 'RECURSO_NAO_ENCONTRADO',
      });
    });

    it('mapeia rejeicao do trigger de transicao para TRANSICAO_INVALIDA', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'CANDIDATO' });
      tx.lote.update.mockRejectedValue(transicaoInvalida());
      await expect(service.confirmar('l1', 'usr-1')).rejects.toMatchObject({ code: 'TRANSICAO_INVALIDA' });
    });

    it('propaga erros que nao sao P2025/transicao invalida', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'CANDIDATO' });
      tx.lote.update.mockRejectedValue(new Error('boom'));
      await expect(service.confirmar('l1', 'usr-1')).rejects.toThrow('boom');
    });
  });

  describe('recusar', () => {
    it('atualiza status/motivoCancelamento quando o lote esta CANDIDATO', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'CANDIDATO' });
      tx.lote.update.mockResolvedValue({
        id: 'l1',
        status: 'CANCELADO',
        motivoCancelamento: 'FORNECEDOR_RECUSOU',
        fornecedorId: 'f1',
      });
      tx.intencaoCompra.findMany.mockResolvedValue([{ compradorId: 'c1' }]);
      const resultado = await service.recusar('l1', 'usr-1');
      expect(resultado).toEqual({
        id: 'l1',
        status: 'CANCELADO',
        motivoCancelamento: 'FORNECEDOR_RECUSOU',
        fornecedorId: 'f1',
      });
      expect(tx.lote.update).toHaveBeenCalledWith({
        where: { id: 'l1' },
        data: { status: 'CANCELADO', motivoCancelamento: 'FORNECEDOR_RECUSOU' },
      });
      expect(auditoria.registrar).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ entidade: 'Lote', entidadeId: 'l1', acao: 'RECUSAR', atorId: 'usr-1' }),
      );
      expect(eventos.emitir).toHaveBeenCalledWith(
        expect.objectContaining({
          loteId: 'l1',
          status: 'CANCELADO',
          motivoCancelamento: 'FORNECEDOR_RECUSOU',
          compradorIds: ['c1'],
          fornecedorId: 'f1',
        }),
      );
    });

    it('rejeita com TRANSICAO_INVALIDA quando o lote ja nao esta CANDIDATO', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'CANCELADO' });
      await expect(service.recusar('l1', 'usr-1')).rejects.toMatchObject({ code: 'TRANSICAO_INVALIDA' });
      expect(tx.lote.update).not.toHaveBeenCalled();
    });

    it('mapeia RLS escondendo a linha para RECURSO_NAO_ENCONTRADO', async () => {
      tx.lote.findUnique.mockResolvedValue(null);
      await expect(service.recusar('l-de-outro-fornecedor', 'usr-1')).rejects.toMatchObject({
        code: 'RECURSO_NAO_ENCONTRADO',
      });
    });

    it('mapeia rejeicao do trigger de transicao para TRANSICAO_INVALIDA', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'CANDIDATO' });
      tx.lote.update.mockRejectedValue(transicaoInvalida());
      await expect(service.recusar('l1', 'usr-1')).rejects.toMatchObject({ code: 'TRANSICAO_INVALIDA' });
    });
  });

  describe('fechar', () => {
    function loteCompleto(overrides: Record<string, unknown> = {}) {
      return {
        id: 'l1',
        fornecedorId: 'f1',
        hub: { fixedDispatchCost: 100, variableCostPerM3: 10 },
        produto: { volumePorUnidadeM3: 0.1 },
        pedidosLote: [
          { id: 'pl1', quantidade: 10, compradorId: 'c1' },
          { id: 'pl2', quantidade: 20, compradorId: 'c2' },
        ],
        ...overrides,
      };
    }

    it('calcula totalCost/costShare proporcional e cria Pagamento RETIDO por PedidoLote', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'ABERTO' });
      tx.lote.findUniqueOrThrow.mockResolvedValue(loteCompleto());
      tx.lote.update.mockResolvedValue({ id: 'l1', status: 'FECHADO', totalCost: 130, fornecedorId: 'f1' });

      const resultado = await service.fechar('l1', 'usr-1');

      // volume total = (10+20)*0.1 = 3 m3; totalCost = 100 + 10*3 = 130
      expect(tx.lote.update).toHaveBeenCalledWith({ where: { id: 'l1' }, data: { status: 'FECHADO', totalCost: 130 } });
      // pl1: volume 1 m3 -> 1/3 * 130 = 43.33...; pl2: volume 2 m3 -> 2/3 * 130 = 86.66...
      expect(tx.pedidoLote.update).toHaveBeenCalledWith({
        where: { id: 'pl1' },
        data: { costShare: expect.closeTo(43.33, 1) },
      });
      expect(tx.pagamento.create).toHaveBeenCalledWith({
        data: { pedidoLoteId: 'pl1', status: 'RETIDO', valor: expect.closeTo(43.33, 1) },
      });
      expect(tx.pagamento.create).toHaveBeenCalledTimes(2);
      expect(resultado).toEqual({ id: 'l1', status: 'FECHADO', totalCost: 130, fornecedorId: 'f1' });
      expect(auditoria.registrar).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ entidade: 'Lote', entidadeId: 'l1', acao: 'FECHAR', atorId: 'usr-1' }),
      );
      // docs/e4-concorrencia.md -- trava advisory por loteId ANTES de ler
      // pedidosLote, serializando contra AdesaoService.aderir concorrente.
      expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
      // E7 (SSE) -- participantes de verdade (pl1/pl2 de loteCompleto()),
      // emitido SO depois do $transaction resolver (ja resolveu aqui).
      expect(eventos.emitir).toHaveBeenCalledWith(
        expect.objectContaining({ loteId: 'l1', status: 'FECHADO', compradorIds: ['c1', 'c2'], fornecedorId: 'f1' }),
      );
    });

    it('lote sem nenhum PedidoLote: totalCost so com custo fixo, sem criar Pagamento', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'ABERTO' });
      tx.lote.findUniqueOrThrow.mockResolvedValue(loteCompleto({ pedidosLote: [] }));
      tx.lote.update.mockResolvedValue({ id: 'l1', status: 'FECHADO', totalCost: 100 });

      await service.fechar('l1', 'usr-1');

      expect(tx.lote.update).toHaveBeenCalledWith({ where: { id: 'l1' }, data: { status: 'FECHADO', totalCost: 100 } });
      expect(tx.pagamento.create).not.toHaveBeenCalled();
    });

    it('rejeita com TRANSICAO_INVALIDA (sem abrir a transacao app_service) quando o lote nao esta ABERTO', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'CANDIDATO' });
      await expect(service.fechar('l1', 'usr-1')).rejects.toMatchObject({ code: 'TRANSICAO_INVALIDA' });
      expect(tx.lote.findUniqueOrThrow).not.toHaveBeenCalled();
    });
  });

  describe('despachar', () => {
    it('ABERTO->FECHADO->DESPACHADO: atualiza status e dispatchDate', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'FECHADO' });
      tx.lote.update.mockResolvedValue({ id: 'l1', status: 'DESPACHADO', fornecedorId: 'f1' });
      tx.pedidoLote.findMany.mockResolvedValue([{ compradorId: 'c1' }]);

      await service.despachar('l1', 'usr-1');

      expect(tx.lote.update).toHaveBeenCalledWith({
        where: { id: 'l1' },
        data: { status: 'DESPACHADO', dispatchDate: expect.any(Date) },
      });
      expect(auditoria.registrar).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ entidade: 'Lote', entidadeId: 'l1', acao: 'DESPACHAR', atorId: 'usr-1' }),
      );
      expect(eventos.emitir).toHaveBeenCalledWith(
        expect.objectContaining({ loteId: 'l1', status: 'DESPACHADO', compradorIds: ['c1'], fornecedorId: 'f1' }),
      );
    });

    it('rejeita com TRANSICAO_INVALIDA quando o lote nao esta FECHADO', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'ABERTO' });
      await expect(service.despachar('l1', 'usr-1')).rejects.toMatchObject({ code: 'TRANSICAO_INVALIDA' });
    });
  });

  describe('entregar', () => {
    it('libera os Pagamento RETIDO e cria o Repasse com o valor somado', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'DESPACHADO' });
      tx.lote.update.mockResolvedValue({ id: 'l1', status: 'ENTREGUE', fornecedorId: 'f1' });
      tx.pedidoLote.findMany.mockResolvedValue([
        { id: 'pl1', compradorId: 'c1' },
        { id: 'pl2', compradorId: 'c2' },
      ]);
      tx.pagamento.findMany.mockResolvedValue([
        { id: 'pg1', valor: 40 },
        { id: 'pg2', valor: 60 },
      ]);
      tx.repasse.create.mockResolvedValue({ id: 'r1', valorTotal: 100 });

      const resultado = await service.entregar('l1', 'usr-1');

      expect(tx.pagamento.updateMany).toHaveBeenCalledWith({
        where: { pedidoLoteId: { in: ['pl1', 'pl2'] }, status: 'RETIDO' },
        data: { status: 'LIBERADO' },
      });
      expect(tx.repasse.create).toHaveBeenCalledWith({
        data: { loteId: 'l1', fornecedorId: 'f1', valorTotal: 100, status: 'AGUARDANDO' },
      });
      expect(auditoria.registrar).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ entidade: 'Lote', entidadeId: 'l1', acao: 'ENTREGAR', atorId: 'usr-1' }),
      );
      expect(resultado).toEqual({ id: 'l1', status: 'ENTREGUE', fornecedorId: 'f1' });
      expect(eventos.emitir).toHaveBeenCalledWith(
        expect.objectContaining({ loteId: 'l1', status: 'ENTREGUE', compradorIds: ['c1', 'c2'], fornecedorId: 'f1' }),
      );
    });

    it('rejeita com TRANSICAO_INVALIDA quando o lote nao esta DESPACHADO', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'FECHADO' });
      await expect(service.entregar('l1', 'usr-1')).rejects.toMatchObject({ code: 'TRANSICAO_INVALIDA' });
    });
  });

  describe('marcarNaoDespachado', () => {
    it('FECHADO->CANCELADO (FORNECEDOR_NAO_DESPACHOU): reembolsa os Pagamento RETIDO', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'FECHADO' });
      tx.lote.update.mockResolvedValue({
        id: 'l1',
        status: 'CANCELADO',
        motivoCancelamento: 'FORNECEDOR_NAO_DESPACHOU',
        fornecedorId: 'f1',
      });
      tx.pedidoLote.findMany.mockResolvedValue([{ id: 'pl1', compradorId: 'c1' }]);

      const resultado = await service.marcarNaoDespachado('l1', 'usr-1');

      expect(tx.lote.update).toHaveBeenCalledWith({
        where: { id: 'l1' },
        data: { status: 'CANCELADO', motivoCancelamento: 'FORNECEDOR_NAO_DESPACHOU' },
      });
      expect(tx.pagamento.updateMany).toHaveBeenCalledWith({
        where: { pedidoLoteId: { in: ['pl1'] }, status: 'RETIDO' },
        data: { status: 'REEMBOLSADO' },
      });
      expect(resultado).toMatchObject({ status: 'CANCELADO' });
      expect(auditoria.registrar).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          entidade: 'Lote',
          entidadeId: 'l1',
          acao: 'MARCAR_NAO_DESPACHADO',
          atorId: 'usr-1',
        }),
      );
      expect(eventos.emitir).toHaveBeenCalledWith(
        expect.objectContaining({
          loteId: 'l1',
          status: 'CANCELADO',
          motivoCancelamento: 'FORNECEDOR_NAO_DESPACHOU',
          compradorIds: ['c1'],
          fornecedorId: 'f1',
        }),
      );
    });

    it('rejeita com TRANSICAO_INVALIDA quando o lote nao esta FECHADO', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'ABERTO' });
      await expect(service.marcarNaoDespachado('l1', 'usr-1')).rejects.toMatchObject({ code: 'TRANSICAO_INVALIDA' });
    });
  });

  describe('meuRepasse', () => {
    it('devolve o repasse quando existe', async () => {
      const repasse = { id: 'r1', loteId: 'l1', fornecedorId: 'f1', valorTotal: 90, status: 'AGUARDANDO' };
      tx.repasse.findUnique.mockResolvedValue(repasse);
      await expect(service.meuRepasse('l1')).resolves.toEqual(repasse);
    });

    it('rejeita com RECURSO_NAO_ENCONTRADO quando a RLS esconde a linha (ou ainda nao existe)', async () => {
      tx.repasse.findUnique.mockResolvedValue(null);
      await expect(service.meuRepasse('l-de-outro-fornecedor')).rejects.toMatchObject({
        code: 'RECURSO_NAO_ENCONTRADO',
      });
    });
  });
});
