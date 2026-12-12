// Mensagens amigaveis compartilhadas por todas as Server Actions (F1-F3)
// -- um unico lugar pra mapear ErrorCode do backend (ver
// apps/backend/src/common/app-exception.ts) pra texto em pt-BR.
const MENSAGENS_ERRO: Record<string, string> = {
  CREDENCIAIS_INVALIDAS: "E-mail ou senha incorretos.",
  EMAIL_JA_CADASTRADO: "Já existe uma conta com este e-mail ou documento.",
  VALIDACAO: "Verifique os dados informados.",
  RECURSO_NAO_ENCONTRADO: "Registro não encontrado.",
  SEM_PERMISSAO: "Você não tem permissão para esta ação.",
  LOTE_JA_FECHADO: "Este lote não está mais aberto para adesão.",
  COMPRADOR_JA_ADERIU: "Você já aderiu a este lote.",
  TRANSICAO_INVALIDA: "Esta ação não é mais válida para o estado atual do lote.",
  DISPONIBILIDADE_JA_EXISTE: "Já existe uma disponibilidade vigente para este produto neste hub.",
  AVALIACAO_NAO_PERMITIDA: "Avaliação só é permitida após o lote ser entregue, ou cancelado por falta de despacho.",
  AVALIACAO_JA_EXISTE: "Este pedido já foi avaliado.",
  // E7 -- rate limiting (@nestjs/throttler): normalizado pelo status 429
  // em lib/api.ts, nao pelo code real do backend (que e so 'ERRO' generico
  // pra ThrottlerException).
  RATE_LIMIT: "Muitas tentativas em pouco tempo. Aguarde um pouco e tente de novo.",
};

export function mensagemAmigavel(code: string): string {
  return MENSAGENS_ERRO[code] ?? "Ocorreu um erro. Tente novamente.";
}
