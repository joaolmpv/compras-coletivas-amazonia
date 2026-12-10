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
