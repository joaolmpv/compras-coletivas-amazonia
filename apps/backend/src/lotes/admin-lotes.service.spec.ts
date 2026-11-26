import { AdminLotesService } from './admin-lotes.service';
import { DbContextService } from '../common/db-context.service';

function buildTxMock() {
  return { lote: { findUnique: jest.fn() } };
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
});
