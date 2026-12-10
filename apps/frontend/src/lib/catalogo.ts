import { fetchApi } from "./api";
import type { Paginado, Produto } from "./types";

// GET /produtos e publico (ver apps/backend/src/catalogo/produtos.controller.ts)
// -- sem accessToken aqui.
export async function listarProdutos(page: number, pageSize = 12): Promise<Paginado<Produto>> {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  return fetchApi<Paginado<Produto>>(`/produtos?${params.toString()}`);
}
