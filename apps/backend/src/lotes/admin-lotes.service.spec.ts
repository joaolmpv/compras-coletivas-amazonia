import { AdminLotesService } from './admin-lotes.service';
import { DbContextService } from '../common/db-context.service';

function buildTxMock() {
  return {
    lote: { findUnique: jest.fn() },
    pagamento: { findMany: jest.fn() },
    repasse: { findUnique: jest.fn() },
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
