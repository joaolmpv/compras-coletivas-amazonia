import { pipeline, type TextClassificationPipeline } from '@huggingface/transformers';

// OE4: analise de sentimento do comentario de uma Avaliacao.
//
// Historico da decisao (08/12/2026): o enunciado original pedia Google
// Cloud NL API (exige billing pre-pago, ~R$200 pra ativar -- inviavel pro
// TCC). Trocado pra HuggingFace Inference API (gratis sem cartao, segundo
// a documentacao) -- mas testado de verdade nesta data contra a conta
// real do usuario e a rota atual da HF ("Inference Providers") devolveu
// 402 Purchase pre-paid credits pra TODOS os modelos testados (incluindo
// o cardiffnlp pedido), nao so esse -- bloqueio de conta/produto, nao de
// configuracao. Resolvido rodando o MESMO modelo localmente (ONNX, via
// @huggingface/transformers) -- sem chamada de rede em runtime (so no
// primeiro download do modelo), sem custo, sem risco de a demo da defesa
// depender de uma API externa estar no ar.
const MODELO = 'onnx-community/twitter-xlm-roberta-base-sentiment-ONNX';

const SCORE_POR_LABEL: Record<string, number> = {
  positive: 1.0,
  neutral: 0.5,
  negative: 0.0,
};

// Lazy + cacheado no modulo: o modelo (quantizado, dtype 'q8') e baixado e
// carregado na memoria uma unica vez por processo -- a primeira chamada
// e lenta (download), as seguintes reusam a mesma instancia.
let classificadorPromise: Promise<TextClassificationPipeline> | null = null;

function obterClassificador(): Promise<TextClassificationPipeline> {
  if (!classificadorPromise) {
    classificadorPromise = pipeline('sentiment-analysis', MODELO, { dtype: 'q8' });
  }
  return classificadorPromise;
}

/** positive=1.0, neutral=0.5, negative=0.0 (3 classes do modelo). Fallback
 * 0.5 (neutro) se a inferencia falhar por qualquer motivo (modelo nao
 * carregou, texto invalido, etc.) -- nunca lanca, so loga e devolve
 * neutro, pra nao travar o calculo do indice composto do fornecedor. */
export async function analisarSentimento(texto: string): Promise<number> {
  try {
    const classificador = await obterClassificador();
    const resultado = await classificador(texto);
    const primeiro = Array.isArray(resultado) ? resultado[0] : resultado;
    const label = primeiro?.label?.toLowerCase();
    return SCORE_POR_LABEL[label as string] ?? 0.5;
  } catch (err) {
    console.error('[reputacao] falha ao analisar sentimento, usando neutro (0.5):', err);
    return 0.5;
  }
}
