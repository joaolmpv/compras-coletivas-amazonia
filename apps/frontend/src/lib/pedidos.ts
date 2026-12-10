import { fetchApi } from "./api";
import type { PedidoLoteComLote, Paginado } from "./types";
import { getAccessToken } from "./auth/session";

// GET /pedidos (comprador) -- F2, historico de adesao (PedidoLote). Ver
// apps/backend/src/lotes/pedidos.controller.ts.
export async function listarMeusPedidos(page: number, pageSize = 20): Promise<Paginado<PedidoLoteComLote>> {
  const accessToken = await getAccessToken();
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  return fetchApi<Paginado<PedidoLoteComLote>>(`/pedidos?${params.toString()}`, {
    accessToken: accessToken ?? undefined,
  });
}
