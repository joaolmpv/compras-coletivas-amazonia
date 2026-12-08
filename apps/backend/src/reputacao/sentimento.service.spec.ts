const classificadorMock = jest.fn();
const pipelineMock = jest.fn().mockResolvedValue(classificadorMock);

jest.mock('@huggingface/transformers', () => ({ pipeline: pipelineMock }));

// Import dinamico DEPOIS do jest.mock -- o modulo cacheia o classificador
// (lazy singleton) na primeira chamada, entao os testes abaixo controlam
// o comportamento via classificadorMock.mockResolvedValueOnce, nao
// recriando o pipeline a cada teste.
import { analisarSentimento } from './sentimento.service';

describe('analisarSentimento', () => {
  beforeEach(() => {
    classificadorMock.mockReset();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('positive -> 1.0', async () => {
    classificadorMock.mockResolvedValueOnce([{ label: 'positive', score: 0.9 }]);
    await expect(analisarSentimento('Produto excelente')).resolves.toBe(1.0);
  });

  it('neutral -> 0.5', async () => {
    classificadorMock.mockResolvedValueOnce([{ label: 'neutral', score: 0.6 }]);
    await expect(analisarSentimento('Chegou no prazo normal')).resolves.toBe(0.5);
  });

  it('negative -> 0.0', async () => {
    classificadorMock.mockResolvedValueOnce([{ label: 'negative', score: 0.8 }]);
    await expect(analisarSentimento('Produto com defeito')).resolves.toBe(0.0);
  });

  it('label em caixa alta tambem e normalizado (toLowerCase)', async () => {
    classificadorMock.mockResolvedValueOnce([{ label: 'POSITIVE', score: 0.9 }]);
    await expect(analisarSentimento('Otimo')).resolves.toBe(1.0);
  });

  it('erro na inferencia -> fallback 0.5 (neutro), loga o erro', async () => {
    classificadorMock.mockRejectedValueOnce(new Error('modelo indisponivel'));
    await expect(analisarSentimento('qualquer texto')).resolves.toBe(0.5);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining('falha ao analisar sentimento'),
      expect.any(Error),
    );
  });

  it('label desconhecido (fora do mapa positive/neutral/negative) -> fallback 0.5', async () => {
    classificadorMock.mockResolvedValueOnce([{ label: 'mixed', score: 0.5 }]);
    await expect(analisarSentimento('texto ambiguo')).resolves.toBe(0.5);
  });
});
