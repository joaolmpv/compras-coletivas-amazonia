import { IntencoesService } from './intencoes.service';
import { DbContextService } from '../common/db-context.service';
import { Prisma } from '@prisma/client';

function buildTxMock() {
  return {
    intencaoCompra: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
    },
  };
}

function prismaErro(code: string) {
  return new Prisma.PrismaClientKnownRequestError('erro', { code, clientVersion: '6.19.3' });
}

describe('IntencoesService', () => {
  let tx: ReturnType<typeof buildTxMock>;
  let service: IntencoesService;

  beforeEach(() => {
    tx = buildTxMock();
    const dbContext = new DbContextService();
    dbContext.tx = tx as never;
    service = new IntencoesService(dbContext);
  });

  describe('listar', () => {
    it('pagina (identidade e so RLS, nao o WHERE)', async () => {
      tx.intencaoCompra.findMany.mockResolvedValue([{ id: 'i1' }]);
      tx.intencaoCompra.count.mockResolvedValue(1);

      const resultado = await service.listar({ page: 1, pageSize: 20 });

      expect(resultado).toEqual({ items: [{ id: 'i1' }], page: 1, pageSize: 20, total: 1 });
    });
  });

  describe('buscarPorId', () => {
    it('lanca RECURSO_NAO_ENCONTRADO quando a RLS esconde a linha (retorna null)', async () => {
      tx.intencaoCompra.findUnique.mockResolvedValue(null);
      await expect(service.buscarPorId('i-de-outro-comprador')).rejects.toMatchObject({
        code: 'RECURSO_NAO_ENCONTRADO',
      });
    });
  });

  describe('criar', () => {
    it('associa a intencao ao compradorId informado (do JWT, nao do payload)', async () => {
      const dto = { produtoId: 'p1', hubId: 'h1', quantidade: 10, vigenciaFim: new Date('2027-01-01') };
      tx.intencaoCompra.create.mockResolvedValue({ id: 'i1', ...dto, compradorId: 'c1' });

      const resultado = await service.criar('c1', dto);

      expect(resultado).toEqual({ id: 'i1', ...dto, compradorId: 'c1' });
      expect(tx.intencaoCompra.create).toHaveBeenCalledWith({ data: { ...dto, compradorId: 'c1' } });
    });

    it('mapeia P2003 (produto/hub inexistente) para RECURSO_NAO_ENCONTRADO', async () => {
      tx.intencaoCompra.create.mockRejectedValue(prismaErro('P2003'));
      const dto = { produtoId: 'p-fake', hubId: 'h1', quantidade: 10, vigenciaFim: new Date() };
      await expect(service.criar('c1', dto)).rejects.toMatchObject({ code: 'RECURSO_NAO_ENCONTRADO' });
    });
  });

  describe('cancelar', () => {
    it('remove quando o DELETE bate uma linha', async () => {
      tx.intencaoCompra.delete.mockResolvedValue({ id: 'i1' });
      await expect(service.cancelar('i1')).resolves.toBeUndefined();
    });

    it('mapeia P2025 (RLS escondeu a linha, ou id nao existe) para RECURSO_NAO_ENCONTRADO', async () => {
      tx.intencaoCompra.delete.mockRejectedValue(prismaErro('P2025'));
      await expect(service.cancelar('i-de-outro-comprador')).rejects.toMatchObject({
        code: 'RECURSO_NAO_ENCONTRADO',
      });
    });

    it('propaga erros que nao sao P2025/P2003', async () => {
      tx.intencaoCompra.delete.mockRejectedValue(new Error('boom'));
      await expect(service.cancelar('i1')).rejects.toThrow('boom');
    });
  });
});
