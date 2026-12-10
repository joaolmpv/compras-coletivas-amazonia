import { AvaliacoesService } from './avaliacoes.service';
import { DbContextService } from '../common/db-context.service';
import { Prisma } from '@prisma/client';

function buildTxMock() {
  return {
    pedidoLote: { findUnique: jest.fn() },
    avaliacao: { create: jest.fn(), findMany: jest.fn(), count: jest.fn(), aggregate: jest.fn() },
  };
}

function p2002() {
  return new Prisma.PrismaClientKnownRequestError('unique violation', { code: 'P2002', clientVersion: '6.19.3' });
}

function avaliacaoNaoPermitida() {
  return new Prisma.PrismaClientUnknownRequestError(
    'avaliacao so e permitida com o lote ENTREGUE, ou CANCELADO por FORNECEDOR_NAO_DESPACHOU (status atual: ABERTO, motivo: null)',
    { clientVersion: '6.19.3' },
  );
}

describe('AvaliacoesService', () => {
  let tx: ReturnType<typeof buildTxMock>;
  let service: AvaliacoesService;

  beforeEach(() => {
    tx = buildTxMock();
    const dbContext = new DbContextService();
    dbContext.tx = tx as never;
    service = new AvaliacoesService(dbContext);
  });

  describe('criar', () => {
    it('deriva fornecedorId do pedidoLote.lote e cria a avaliacao', async () => {
      tx.pedidoLote.findUnique.mockResolvedValue({ id: 'pl1', lote: { fornecedorId: 'f1' } });
      tx.avaliacao.create.mockResolvedValue({ id: 'a1', rating: 5 });

      const resultado = await service.criar('c1', { pedidoLoteId: 'pl1', rating: 5, comment: 'otimo' });

      expect(tx.avaliacao.create).toHaveBeenCalledWith({
        data: { pedidoLoteId: 'pl1', compradorId: 'c1', fornecedorId: 'f1', rating: 5, comment: 'otimo' },
      });
      expect(resultado).toEqual({ id: 'a1', rating: 5 });
    });

    it('rejeita com RECURSO_NAO_ENCONTRADO quando a RLS esconde o pedido (ou nao existe)', async () => {
      tx.pedidoLote.findUnique.mockResolvedValue(null);
      await expect(service.criar('c1', { pedidoLoteId: 'pl-de-outro', rating: 5 })).rejects.toMatchObject({
        code: 'RECURSO_NAO_ENCONTRADO',
      });
      expect(tx.avaliacao.create).not.toHaveBeenCalled();
    });

    it('mapeia P2002 (pedidoLoteId unico) para AVALIACAO_JA_EXISTE', async () => {
      tx.pedidoLote.findUnique.mockResolvedValue({ id: 'pl1', lote: { fornecedorId: 'f1' } });
      tx.avaliacao.create.mockRejectedValue(p2002());
      await expect(service.criar('c1', { pedidoLoteId: 'pl1', rating: 5 })).rejects.toMatchObject({
        code: 'AVALIACAO_JA_EXISTE',
      });
    });

    it('mapeia rejeicao do trigger fn_avaliacao_requer_entregue para AVALIACAO_NAO_PERMITIDA', async () => {
      tx.pedidoLote.findUnique.mockResolvedValue({ id: 'pl1', lote: { fornecedorId: 'f1' } });
      tx.avaliacao.create.mockRejectedValue(avaliacaoNaoPermitida());
      await expect(service.criar('c1', { pedidoLoteId: 'pl1', rating: 5 })).rejects.toMatchObject({
        code: 'AVALIACAO_NAO_PERMITIDA',
      });
    });

    it('propaga erros nao mapeados', async () => {
      tx.pedidoLote.findUnique.mockResolvedValue({ id: 'pl1', lote: { fornecedorId: 'f1' } });
      tx.avaliacao.create.mockRejectedValue(new Error('boom'));
      await expect(service.criar('c1', { pedidoLoteId: 'pl1', rating: 5 })).rejects.toThrow('boom');
    });
  });

  describe('listarPublicas', () => {
    it('filtra por fornecedorId, pagina e devolve a media -- sem compradorId nos itens', async () => {
      const item = { rating: 4, comment: 'bom', createdAt: new Date('2026-01-01') };
      tx.avaliacao.findMany.mockResolvedValue([item]);
      tx.avaliacao.count.mockResolvedValue(1);
      tx.avaliacao.aggregate.mockResolvedValue({ _avg: { rating: 4 } });

      const resultado = await service.listarPublicas({ page: 1, pageSize: 20, fornecedorId: 'f1' });

      expect(tx.avaliacao.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { fornecedorId: 'f1' },
          select: { rating: true, comment: true, createdAt: true },
        }),
      );
      expect(resultado).toEqual({ items: [item], page: 1, pageSize: 20, total: 1, mediaRating: 4 });
    });

    it('mediaRating null quando nao ha avaliacoes', async () => {
      tx.avaliacao.findMany.mockResolvedValue([]);
      tx.avaliacao.count.mockResolvedValue(0);
      tx.avaliacao.aggregate.mockResolvedValue({ _avg: { rating: null } });

      const resultado = await service.listarPublicas({ page: 1, pageSize: 20, fornecedorId: 'f1' });

      expect(resultado.mediaRating).toBeNull();
    });
  });
});
