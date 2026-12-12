// Espelha os tipos do backend (apps/backend/src/common/principal.ts e
// apps/backend/src/common/pagination.ts) -- so os campos que o
// frontend realmente usa.

export type PapelUsuario = "COMPRADOR" | "FORNECEDOR" | "ADMIN";

export interface Principal {
  sub: string;
  role: PapelUsuario;
  perfilId: string | null;
}

export type CategoriaProduto = "GERAL" | "PERECIVEL" | "SENSIVEL" | "ALTO_VALOR";

export interface Produto {
  id: string;
  name: string;
  description: string | null;
  precoPorUnidade: number;
  unidadeComercial: string;
  pesoPorUnidadeKg: number;
  volumePorUnidadeM3: number;
  categoria: CategoriaProduto;
  fornecedorId: string;
  createdAt: string;
}

export interface Paginado<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface TokensResponse {
  accessToken: string;
  refreshToken: string;
}

export interface HubLogistico {
  id: string;
  name: string;
  city: string;
}

export type StatusIntencaoCompra = "ATIVA" | "EXPIRADA" | "CASADA";

export interface IntencaoCompra {
  id: string;
  compradorId: string;
  produtoId: string;
  hubId: string;
  quantidade: number;
  vigenciaFim: string;
  status: StatusIntencaoCompra;
  createdAt: string;
  // Setado pelo job de casamento (E5) quando status vira CASADA -- a API
  // sempre devolve o campo (coluna escalar do Prisma, sem select
  // explicito), so nao estava declarado aqui ainda. Usado so pra decidir
  // a mensagem de compatibilidade na tela (ver intencao-card.tsx) -- o
  // comprador NAO tem acesso a GET /lotes/:id enquanto nao aderiu
  // (fn_breakdown_lote e fail-closed a participante), por isso nunca
  // linkamos direto pro lote, so avisamos que casou.
  loteId: string | null;
}

export type StatusLote = "CANDIDATO" | "ABERTO" | "FECHADO" | "DESPACHADO" | "ENTREGUE" | "CANCELADO";

export type MotivoCancelamento =
  | "FORNECEDOR_RECUSOU"
  | "FORNECEDOR_NAO_DESPACHOU"
  | "EXPIRACAO_SEM_CONFIRMACAO"
  | "DEMANDA_INSUFICIENTE"
  | "ADMIN_OVERRIDE";

export interface Lote {
  id: string;
  produtoId: string;
  fornecedorId: string;
  hubId: string;
  status: StatusLote;
  totalQuantidade: number;
  totalCost: number | null;
  dispatchDate: string | null;
  motivoCancelamento: MotivoCancelamento | null;
  createdAt: string;
}

/** Forma devolvida por GET /lotes-abertos -- unica listagem de Lote que
 * inclui produto/hub (ver AdesaoService.listarDisponiveis no backend). */
export interface LoteDisponivel extends Lote {
  produto: Pick<Produto, "name" | "unidadeComercial" | "precoPorUnidade">;
  hub: Pick<HubLogistico, "name" | "city">;
}

export interface PedidoLote {
  id: string;
  loteId: string;
  compradorId: string;
  quantidade: number;
  costShare: number | null;
}

/** Forma devolvida por GET /pedidos (ver AdesaoService.meusPedidos). */
export interface PedidoLoteComLote extends PedidoLote {
  // F3: so o id (nunca o conteudo) -- so pra decidir se mostra "avaliar".
  avaliacao: { id: string } | null;
  lote: {
    status: StatusLote;
    totalCost: number | null;
    motivoCancelamento: MotivoCancelamento | null;
    produto: Pick<Produto, "name" | "unidadeComercial">;
    hub: Pick<HubLogistico, "name" | "city">;
  };
}

export interface BreakdownLote {
  loteId: string;
  status: StatusLote | null;
  totalCost: number | null;
  minhaLinha: { quantidade: number; volumeM3: number; costShare: number | null } | null;
  outrosParticipantes: Array<{ quantidade: number; volumeM3: number; costShare: number | null }>;
}

export type StatusPagamento = "PENDENTE" | "RETIDO" | "LIBERADO" | "REEMBOLSADO" | "EXPIRADO";

export interface Pagamento {
  id: string;
  status: StatusPagamento;
  valor: number;
  gatewayRef: string | null;
  createdAt: string;
  updatedAt: string;
}

export type StatusRepasse = "AGUARDANDO" | "LIBERADO";

export interface Repasse {
  id: string;
  loteId: string;
  fornecedorId: string;
  valorTotal: number;
  status: StatusRepasse;
  createdAt: string;
}

export interface DisponibilidadeFornecedor {
  id: string;
  produtoId: string;
  fornecedorId: string;
  hubId: string;
  quantidadeMinima: number;
  quantidadeMaxima: number;
  prazoMaximoEsperaDias: number;
  vigenciaInicio: string;
  vigenciaFim: string | null;
  createdAt: string;
}

export interface Fornecedor {
  id: string;
  name: string;
  // reputationScore: indice composto da OE4 (sentimento + metricas
  // operacionais) -- ainda nao calculado, por isso sempre null por agora.
  // NAO e a media simples de rating (ver AvaliacaoPublica/mediaRating).
  reputationScore: number | null;
  createdAt: string;
}

export interface AvaliacaoPublica {
  rating: number;
  comment: string | null;
  createdAt: string;
}

export interface ListaAvaliacoesPublica extends Paginado<AvaliacaoPublica> {
  mediaRating: number | null;
}

/** Forma devolvida por GET /admin/lotes (ver AdminLotesService.listar) --
 * so a tela admin usa isto, D-E: sem anonimizacao, qualquer fornecedor. */
export interface AdminLote extends Lote {
  produto: Pick<Produto, "name" | "unidadeComercial">;
  hub: Pick<HubLogistico, "name" | "city">;
  fornecedor: Pick<Fornecedor, "id" | "name" | "reputationScore"> | null;
}

/** Forma devolvida por GET /admin/auditoria/verificar (AuditoriaService.
 * verificarCadeia, E6). */
export interface ResultadoVerificacaoAuditoria {
  totalLinhas: number;
  integra: boolean;
  primeiraQuebraId: string | null;
  detalhe: string | null;
}

/** Forma devolvida por POST /admin/casamento/executar (ver
 * CasamentoService.ResultadoCasamento no backend). */
export interface ResultadoCasamento {
  lotesCriados: string[];
  descartadosPorCapacidade: number;
}

/** E7 -- payload de cada evento SSE (EventosLoteService.EventoLote no
 * backend). compradorIds nunca chega aqui de verdade pro comprador olhar
 * a lista inteira -- o filtro por identidade ja aconteceu no servidor
 * (EventosLoteService), isto so reflete o shape do que É escrito no
 * stream. */
export interface EventoLote {
  loteId: string;
  status: StatusLote;
  // Omitido no JSON (nao null) quando o evento nao e de cancelamento --
  // o backend so inclui a chave quando o campo e passado explicitamente.
  motivoCancelamento?: MotivoCancelamento | null;
  compradorIds: string[];
  fornecedorId: string;
  timestamp: string;
}
