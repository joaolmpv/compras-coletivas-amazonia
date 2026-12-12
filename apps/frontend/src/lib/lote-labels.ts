// Rótulos compartilhados em pt-BR pra status de Lote/Pagamento/Repasse --
// extraído de breakdown-card.tsx/pedido-card.tsx (estava duplicado nos
// dois) pra ser reusado também pela notificação de SSE (PARTE 3).
//
// "TOM" (reformulação visual): cada status mapeia pra uma cor de Badge --
// mesmo esquema em todo o app, pra quem usa a plataforma reconhecer o
// estado sem precisar ler o texto inteiro (ver components/ui/badge.tsx).
import type { TomBadge } from "@/components/ui/badge";

export const STATUS_LOTE_LABEL: Record<string, string> = {
  CANDIDATO: "Candidato (aguardando confirmação do fornecedor)",
  ABERTO: "Aberto",
  FECHADO: "Fechado",
  DESPACHADO: "Despachado",
  ENTREGUE: "Entregue",
  CANCELADO: "Cancelado",
};

export const STATUS_LOTE_TOM: Record<string, TomBadge> = {
  CANDIDATO: "atencao",
  ABERTO: "info",
  FECHADO: "atencao",
  DESPACHADO: "info",
  ENTREGUE: "sucesso",
  CANCELADO: "perigo",
};

export const STATUS_PAGAMENTO_LABEL: Record<string, string> = {
  PENDENTE: "Pendente",
  RETIDO: "Retido (em garantia)",
  LIBERADO: "Liberado",
  REEMBOLSADO: "Reembolsado",
  EXPIRADO: "Expirado",
};

export const STATUS_PAGAMENTO_TOM: Record<string, TomBadge> = {
  PENDENTE: "neutro",
  RETIDO: "atencao",
  LIBERADO: "sucesso",
  REEMBOLSADO: "perigo",
  EXPIRADO: "perigo",
};

export const STATUS_REPASSE_LABEL: Record<string, string> = {
  AGUARDANDO: "Aguardando liberação",
  LIBERADO: "Liberado",
};

export const STATUS_REPASSE_TOM: Record<string, TomBadge> = {
  AGUARDANDO: "atencao",
  LIBERADO: "sucesso",
};

export const STATUS_INTENCAO_LABEL: Record<string, string> = {
  ATIVA: "Ativa (aguardando compatibilidade)",
  CASADA: "Compatível! Casada com um lote",
  EXPIRADA: "Expirada sem compatibilidade",
};

export const STATUS_INTENCAO_TOM: Record<string, TomBadge> = {
  ATIVA: "info",
  CASADA: "sucesso",
  EXPIRADA: "perigo",
};

export const MOTIVO_CANCELAMENTO_LABEL: Record<string, string> = {
  FORNECEDOR_RECUSOU: "O fornecedor recusou o candidato",
  FORNECEDOR_NAO_DESPACHOU: "O fornecedor não despachou",
  EXPIRACAO_SEM_CONFIRMACAO: "Expirou sem confirmação",
  DEMANDA_INSUFICIENTE: "Demanda insuficiente",
  ADMIN_OVERRIDE: "Cancelado pela administração",
};

/** Sequência da máquina de estados "normal" (sem cancelamento) -- usada
 * pela linha do tempo visual (rastreio simulado, ver linha-do-tempo-lote.tsx).
 * CANCELADO fica fora daqui, tratado como ramo separado no componente. */
export const SEQUENCIA_STATUS_LOTE = ["CANDIDATO", "ABERTO", "FECHADO", "DESPACHADO", "ENTREGUE"] as const;
