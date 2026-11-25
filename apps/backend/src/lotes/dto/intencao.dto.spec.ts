import { CriarIntencaoSchema, ListarIntencoesQuerySchema } from './intencao.dto';

describe('CriarIntencaoSchema', () => {
  const vigenciaFutura = new Date(Date.now() + 86_400_000).toISOString();

  it('aceita um payload valido', () => {
    const resultado = CriarIntencaoSchema.parse({
      produtoId: 'p1',
      hubId: 'h1',
      quantidade: 10,
      vigenciaFim: vigenciaFutura,
    });
    expect(resultado.produtoId).toBe('p1');
    expect(resultado.quantidade).toBe(10);
    expect(resultado.vigenciaFim).toBeInstanceOf(Date);
  });

  it('rejeita quantidade nao positiva', () => {
    expect(() =>
      CriarIntencaoSchema.parse({ produtoId: 'p1', hubId: 'h1', quantidade: 0, vigenciaFim: vigenciaFutura }),
    ).toThrow();
  });

  it('rejeita vigenciaFim no passado', () => {
    expect(() =>
      CriarIntencaoSchema.parse({
        produtoId: 'p1',
        hubId: 'h1',
        quantidade: 10,
        vigenciaFim: '2020-01-01',
      }),
    ).toThrow();
  });

  it('rejeita sem produtoId/hubId', () => {
    expect(() => CriarIntencaoSchema.parse({ quantidade: 10, vigenciaFim: vigenciaFutura })).toThrow();
  });
});

describe('ListarIntencoesQuerySchema', () => {
  it('aplica defaults de paginacao', () => {
    expect(ListarIntencoesQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
  });
});
