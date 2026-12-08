import { mulberry32, clamp, gerarLote, gerarComentarioERating } from './seed-reputacao';

describe('mulberry32', () => {
  it('e deterministico -- mesma seed produz a mesma sequencia', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('seeds diferentes produzem sequencias diferentes', () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    expect(a()).not.toBe(b());
  });

  it('sempre devolve um numero em [0, 1)', () => {
    const rng = mulberry32(7);
    for (let i = 0; i < 100; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('clamp', () => {
  it('nao altera valor dentro do intervalo', () => {
    expect(clamp(3, 1, 5)).toBe(3);
  });
  it('limita pelo minimo', () => {
    expect(clamp(-1, 1, 5)).toBe(1);
  });
  it('limita pelo maximo', () => {
    expect(clamp(10, 1, 5)).toBe(5);
  });
});

describe('gerarLote', () => {
  // thetaF e o limiar de entrega/rng sao estocasticos (rng compartilhado,
  // seedado uma vez no import do modulo) -- os testes abaixo verificam
  // PROPRIEDADES estatisticas em muitas amostras, nao um valor exato.
  it('fornecedor com thetaF=1 entrega a grande maioria dos lotes', () => {
    const amostras = Array.from({ length: 200 }, () => gerarLote(1, new Date('2026-01-01')));
    const taxaEntrega = amostras.filter((l) => l.status === 'ENTREGUE').length / amostras.length;
    expect(taxaEntrega).toBeGreaterThan(0.85); // limiar teorico = 0.95
  });

  it('fornecedor com thetaF=0 entrega bem menos que thetaF=1', () => {
    const bons = Array.from({ length: 300 }, () => gerarLote(1, new Date('2026-01-01')));
    const maus = Array.from({ length: 300 }, () => gerarLote(0, new Date('2026-01-01')));
    const taxaBons = bons.filter((l) => l.status === 'ENTREGUE').length / bons.length;
    const taxaMaus = maus.filter((l) => l.status === 'ENTREGUE').length / maus.length;
    expect(taxaBons).toBeGreaterThan(taxaMaus);
  });

  it('todo lote ENTREGUE tem dispatchDate preenchido e elegivel para avaliacao', () => {
    const amostras = Array.from({ length: 50 }, () => gerarLote(0.5, new Date('2026-01-01')));
    for (const lote of amostras.filter((l) => l.status === 'ENTREGUE')) {
      expect(lote.dispatchDate).not.toBeNull();
      expect(lote.elegivelAvaliacao).toBe(true);
    }
  });

  it('CANCELADO por FORNECEDOR_NAO_DESPACHOU e elegivel; por FORNECEDOR_RECUSOU nao e', () => {
    const amostras = Array.from({ length: 300 }, () => gerarLote(0.3, new Date('2026-01-01')));
    const naoDespachou = amostras.filter((l) => l.motivoCancelamento === 'FORNECEDOR_NAO_DESPACHOU');
    const recusou = amostras.filter((l) => l.motivoCancelamento === 'FORNECEDOR_RECUSOU');
    expect(naoDespachou.length).toBeGreaterThan(0);
    expect(recusou.length).toBeGreaterThan(0);
    expect(naoDespachou.every((l) => l.elegivelAvaliacao)).toBe(true);
    expect(recusou.every((l) => !l.elegivelAvaliacao)).toBe(true);
  });
});

describe('gerarComentarioERating', () => {
  it('rating sempre entre 1 e 5', () => {
    for (const thetaF of [0, 0.3, 0.5, 0.7, 1]) {
      for (let i = 0; i < 30; i++) {
        const { rating } = gerarComentarioERating(thetaF);
        expect(rating).toBeGreaterThanOrEqual(1);
        expect(rating).toBeLessThanOrEqual(5);
      }
    }
  });

  it('thetaF alto produz rating medio mais alto que thetaF baixo', () => {
    const altos = Array.from({ length: 200 }, () => gerarComentarioERating(1).rating);
    const baixos = Array.from({ length: 200 }, () => gerarComentarioERating(0).rating);
    const mediaAlta = altos.reduce((a, b) => a + b, 0) / altos.length;
    const mediaBaixa = baixos.reduce((a, b) => a + b, 0) / baixos.length;
    expect(mediaAlta).toBeGreaterThan(mediaBaixa);
  });

  it('sempre devolve um comentario nao vazio', () => {
    const { comment } = gerarComentarioERating(0.5);
    expect(typeof comment).toBe('string');
    expect(comment.length).toBeGreaterThan(0);
  });
});
