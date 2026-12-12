// Rótulos compartilhados em pt-BR pra status de Lote/Pagamento/Repasse --
// extraído de breakdown-card.tsx/pedido-card.tsx (estava duplicado nos
// dois) pra ser reusado também pela notificação de SSE (PARTE 3).

export const STATUS_LOTE_LABEL: Record<string, string> = {
  CANDIDATO: "Candidato (aguardando confirmação do fornecedor)",
  ABERTO: "Aberto",
  FECHADO: "Fechado",
  DESPACHADO: "Despachado",
  ENTREGUE: "Entregue",
  CANCELADO: "Cancelado",
};

export const STATUS_PAGAMENTO_LABEL: Record<string, string> = {
  PENDENTE: "Pendente",
  RETIDO: "Retido (em garantia)",
  LIBERADO: "Liberado",
  REEMBOLSADO: "Reembolsado",
  EXPIRADO: "Expirado",
};

export const MOTIVO_CANCELAMENTO_LABEL: Record<string, string> = {
  FORNECEDOR_RECUSOU: "O fornecedor recusou o candidato",
  FORNECEDOR_NAO_DESPACHOU: "O fornecedor não despachou",
  EXPIRACAO_SEM_CONFIRMACAO: "Expirou sem confirmação",
  DEMANDA_INSUFICIENTE: "Demanda insuficiente",
  ADMIN_OVERRIDE: "Cancelado pela administração",
};
