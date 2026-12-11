import { AdminLotesService } from './admin-lotes.service';
import { DbContextService } from '../common/db-context.service';

function buildTxMock() {
  return {
    lote: { findUnique: jest.fn(), findMany: jest.fn(), count: jest.fn() },
    pagamento: { findMany: jest.fn() },
    repasse: { findUnique: jest.fn() },
    fornecedor: { findMany: jest.fn() },
  };
}

describe('AdminLotesService', () => {
  let tx: ReturnType<typeof buildTxMock>;
  let service: AdminLotesService;

  beforeEach(() => {
    tx = buildTxMock();
    const dbContext = new DbContextService();
    dbContext.tx = tx as never;
    service = new AdminLotesService(dbContext);
  });

  describe('listar', () => {
    it('pagina todos os lotes (qualquer fornecedor, D-E) com o nome do fornecedor anexado por fora (join em TS)', async () => {
      tx.lote.findMany.mockResolvedValue([
        { id: 'l1', fornecedorId: 'f1', status: 'ABERTO', produto: { name: 'Produto X' }, hub: { name: 'Hub X' } },
        { id: 'l2', fornecedorId: 'f2', status: 'CANDIDATO', produto: { name: 'Produto Y' }, hub: { name: 'Hub Y' } },
      ]);
      tx.lote.count.mockResolvedValue(2);
      tx.fornecedor.findMany.mockResolvedValue([
        { id: 'f1', name: 'Fornecedor A', reputationScore: 4.5 },
        { id: 'f2', name: 'Fornecedor B', reputationScore: null },
      ]);

      const resultado = await service.listar({ page: 1, pageSize: 20 });

      expect(tx.fornecedor.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: { in: ['f1', 'f2'] } } }),
      );
      expect(resultado).toEqual({
        items: [
          {
            id: 'l1',
            fornecedorId: 'f1',
            status: 'ABERTO',
            produto: { name: 'Produto X' },
            hub: { name: 'Hub X' },
            fornecedor: { id: 'f1', name: 'Fornecedor A', reputationScore: 4.5 },
          },
          {
            id: 'l2',
            fornecedorId: 'f2',
            status: 'CANDIDATO',
            produto: { name: 'Produto Y' },
            hub: { name: 'Hub Y' },
            fornecedor: { id: 'f2', name: 'Fornecedor B', reputationScore: null },
          },
        ],
        page: 1,
        pageSize: 20,
        total: 2,
      });
    });

    it('fornecedor fica null se por algum motivo nao for encontrado (nunca quebra a listagem)', async () => {
      tx.lote.findMany.mockResolvedValue([{ id: 'l1', fornecedorId: 'f-orfao', status: 'ABERTO' }]);
      tx.lote.count.mockResolvedValue(1);
      tx.fornecedor.findMany.mockResolvedValue([]);

      const resultado = await service.listar({ page: 1, pageSize: 20 });

      expect((resultado.items[0] as { fornecedor: unknown }).fornecedor).toBeNull();
    });
  });

  it('rejeita com RECURSO_NAO_ENCONTRADO quando o lote nao existe', async () => {
    tx.lote.findUnique.mockResolvedValue(null);
    await expect(service.breakdown('l-inexistente')).rejects.toMatchObject({
      code: 'RECURSO_NAO_ENCONTRADO',
    });
  });

  it('calcula costShare proporcional, sem anonimizar nenhum comprador', async () => {
    tx.lote.findUnique.mockResolvedValue({
      id: 'l1',
      status: 'ABERTO',
      totalCost: 90,
      produto: { volumePorUnidadeM3: 0.5 },
      pedidosLote: [
        { compradorId: 'c1', quantidade: 20 },
        { compradorId: 'c2', quantidade: 10 },
      ],
    });

    const resultado = await service.breakdown('l1');

    expect(resultado).toEqual({
      loteId: 'l1',
      status: 'ABERTO',
      totalCost: 90,
      participantes: [
        { compradorId: 'c1', quantidade: 20, volumeM3: 10, costShare: 60 },
        { compradorId: 'c2', quantidade: 10, volumeM3: 5, costShare: 30 },
      ],
    });
  });

  it('costShare vem null quando Lote.totalCost ainda nao foi preenchido', async () => {
    tx.lote.findUnique.mockResolvedValue({
      id: 'l1',
      status: 'ABERTO',
      totalCost: null,
      produto: { volumePorUnidadeM3: 0.5 },
      pedidosLote: [{ compradorId: 'c1', quantidade: 20 }],
    });

    const resultado = await service.breakdown('l1');

    expect(resultado.participantes[0].costShare).toBeNull();
  });

  it('nao quebra com divisao por zero quando o lote ainda nao tem nenhum participante', async () => {
    tx.lote.findUnique.mockResolvedValue({
      id: 'l1',
      status: 'ABERTO',
      totalCost: 90,
      produto: { volumePorUnidadeM3: 0.5 },
      pedidosLote: [],
    });

    const resultado = await service.breakdown('l1');

    expect(resultado.participantes).toEqual([]);
  });

  describe('pagamentos', () => {
    it('rejeita com RECURSO_NAO_ENCONTRADO quando o lote nao existe', async () => {
      tx.lote.findUnique.mockResolvedValue(null);
      await expect(service.pagamentos('l-inexistente')).rejects.toMatchObject({
        code: 'RECURSO_NAO_ENCONTRADO',
      });
      expect(tx.pagamento.findMany).not.toHaveBeenCalled();
    });

    it('lista todos os Pagamento do lote (um por PedidoLote), sem anonimizar', async () => {
      tx.lote.findUnique.mockResolvedValue({ id: 'l1' });
      const pagamentos = [{ id: 'pg1', status: 'RETIDO', valor: 50 }];
      tx.pagamento.findMany.mockResolvedValue(pagamentos);

      await expect(service.pagamentos('l1')).resolves.toEqual(pagamentos);
      expect(tx.pagamento.findMany).toHaveBeenCalledWith({ where: { pedidoLote: { loteId: 'l1' } } });
    });
  });

  describe('repasse', () => {
    it('devolve o repasse quando existe', async () => {
      const repasse = { id: 'r1', loteId: 'l1', fornecedorId: 'f1', valorTotal: 90 };
      tx.repasse.findUnique.mockResolvedValue(repasse);
      await expect(service.repasse('l1')).resolves.toEqual(repasse);
    });

    it('rejeita com RECURSO_NAO_ENCONTRADO quando ainda nao existe', async () => {
      tx.repasse.findUnique.mockResolvedValue(null);
      await expect(service.repasse('l1')).rejects.toMatchObject({ code: 'RECURSO_NAO_ENCONTRADO' });
    });
  });
});
