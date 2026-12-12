import { fetchApi } from "./api";
import { getAccessToken } from "./auth/session";
import type { AdminLote, Paginado } from "./types";

// GET /admin/lotes exige papel ADMIN (ver AdminLotesController no
// backend) -- accessToken sempre obrigatorio aqui, nunca publico como
// listarProdutos/buscarFornecedor.
export async function listarLotesAdmin(page: number, pageSize = 20): Promise<Paginado<AdminLote>> {
  const accessToken = await getAccessToken();
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  return fetchApi<Paginado<AdminLote>>(`/admin/lotes?${params.toString()}`, {
    accessToken: accessToken ?? undefined,
  });
}
