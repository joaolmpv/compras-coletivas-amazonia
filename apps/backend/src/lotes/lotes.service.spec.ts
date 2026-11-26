import { LotesService } from './lotes.service';
import { DbContextService } from '../common/db-context.service';
import { Prisma } from '@prisma/client';

function buildTxMock() {
  return {
    lote: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    repasse: {
      findUnique: jest.fn(),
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
  let service: LotesService;

  beforeEach(() => {
    tx = buildTxMock();
    const dbContext = new DbContextService();
    dbContext.tx = tx as never;
    service = new LotesService(dbContext);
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
      tx.lote.update.mockResolvedValue({ id: 'l1', status: 'ABERTO' });
      const resultado = await service.confirmar('l1');
      expect(resultado).toEqual({ id: 'l1', status: 'ABERTO' });
      expect(tx.lote.update).toHaveBeenCalledWith({ where: { id: 'l1' }, data: { status: 'ABERTO' } });
    });

    it('rejeita com TRANSICAO_INVALIDA (sem nem tentar o UPDATE) quando o lote ja nao esta CANDIDATO', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'ABERTO' });
      await expect(service.confirmar('l1')).rejects.toMatchObject({ code: 'TRANSICAO_INVALIDA' });
      expect(tx.lote.update).not.toHaveBeenCalled();
    });

    it('mapeia RLS escondendo a linha (ou id nao existe) para RECURSO_NAO_ENCONTRADO', async () => {
      tx.lote.findUnique.mockResolvedValue(null);
      await expect(service.confirmar('l-de-outro-fornecedor')).rejects.toMatchObject({
        code: 'RECURSO_NAO_ENCONTRADO',
      });
      expect(tx.lote.update).not.toHaveBeenCalled();
    });

    it('mapeia P2025 do UPDATE (corrida: lote mudou de estado entre o check e o update) para RECURSO_NAO_ENCONTRADO', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'CANDIDATO' });
      tx.lote.update.mockRejectedValue(p2025());
      await expect(service.confirmar('l1')).rejects.toMatchObject({
        code: 'RECURSO_NAO_ENCONTRADO',
      });
    });

    it('mapeia rejeicao do trigger de transicao para TRANSICAO_INVALIDA', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'CANDIDATO' });
      tx.lote.update.mockRejectedValue(transicaoInvalida());
      await expect(service.confirmar('l1')).rejects.toMatchObject({ code: 'TRANSICAO_INVALIDA' });
    });

    it('propaga erros que nao sao P2025/transicao invalida', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'CANDIDATO' });
      tx.lote.update.mockRejectedValue(new Error('boom'));
      await expect(service.confirmar('l1')).rejects.toThrow('boom');
    });
  });

  describe('recusar', () => {
    it('atualiza status/motivoCancelamento quando o lote esta CANDIDATO', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'CANDIDATO' });
      tx.lote.update.mockResolvedValue({ id: 'l1', status: 'CANCELADO', motivoCancelamento: 'FORNECEDOR_RECUSOU' });
      const resultado = await service.recusar('l1');
      expect(resultado).toEqual({ id: 'l1', status: 'CANCELADO', motivoCancelamento: 'FORNECEDOR_RECUSOU' });
      expect(tx.lote.update).toHaveBeenCalledWith({
        where: { id: 'l1' },
        data: { status: 'CANCELADO', motivoCancelamento: 'FORNECEDOR_RECUSOU' },
      });
    });

    it('rejeita com TRANSICAO_INVALIDA quando o lote ja nao esta CANDIDATO', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'CANCELADO' });
      await expect(service.recusar('l1')).rejects.toMatchObject({ code: 'TRANSICAO_INVALIDA' });
      expect(tx.lote.update).not.toHaveBeenCalled();
    });

    it('mapeia RLS escondendo a linha para RECURSO_NAO_ENCONTRADO', async () => {
      tx.lote.findUnique.mockResolvedValue(null);
      await expect(service.recusar('l-de-outro-fornecedor')).rejects.toMatchObject({
        code: 'RECURSO_NAO_ENCONTRADO',
      });
    });

    it('mapeia rejeicao do trigger de transicao para TRANSICAO_INVALIDA', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1', status: 'CANDIDATO' });
      tx.lote.update.mockRejectedValue(transicaoInvalida());
      await expect(service.recusar('l1')).rejects.toMatchObject({ code: 'TRANSICAO_INVALIDA' });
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
