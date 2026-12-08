import { pearson, interpretar } from './analisar-correlacao';

describe('pearson', () => {
  it('correlacao perfeita positiva -> r = 1', () => {
    expect(pearson([1, 2, 3, 4], [10, 20, 30, 40])).toBeCloseTo(1, 5);
  });

  it('correlacao perfeita negativa -> r = -1', () => {
    expect(pearson([1, 2, 3, 4], [40, 30, 20, 10])).toBeCloseTo(-1, 5);
  });

  it('sem nenhuma relacao linear (variancia zero em y) -> r = 0', () => {
    expect(pearson([1, 2, 3, 4], [5, 5, 5, 5])).toBe(0);
  });

  it('exemplo com ruido -- r proximo de 1 mas nao exato', () => {
    const x = [1, 2, 3, 4, 5];
    const y = [1.1, 2.1, 2.9, 4.2, 4.8];
    const r = pearson(x, y);
    expect(r).toBeGreaterThan(0.95);
    expect(r).toBeLessThan(1);
  });
});

describe('interpretar', () => {
  it('|r| > 0.7 -> forte', () => {
    expect(interpretar(0.94)).toBe('forte');
    expect(interpretar(-0.95)).toBe('forte');
  });

  it('0.4 <= |r| <= 0.7 -> moderada', () => {
    expect(interpretar(0.6)).toBe('moderada');
    expect(interpretar(-0.4)).toBe('moderada');
  });

  it('|r| < 0.4 -> fraca', () => {
    expect(interpretar(0.1)).toBe('fraca');
    expect(interpretar(0)).toBe('fraca');
  });
});
