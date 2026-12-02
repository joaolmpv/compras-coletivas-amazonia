import { ApiError, fetchApi } from "./api";
import type { BreakdownLote, LoteDisponivel, Pagamento, Paginado } from "./types";
import { getAccessToken } from "./auth/session";

// GET /lotes-abertos (comprador) -- F2, ver apps/backend/src/lotes/
// lotes-abertos.controller.ts. Path fora de "/lotes/..." de proposito
// (evita colisao com GET /lotes/:id do fornecedor).
export async function listarLotesAbertos(page: number, pageSize = 20): Promise<Paginado<LoteDisponivel>> {
  const accessToken = await getAccessToken();
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  return fetchApi<Paginado<LoteDisponivel>>(`/lotes-abertos?${params.toString()}`, {
    accessToken: accessToken ?? undefined,
  });
}

export async function buscarBreakdown(loteId: string): Promise<BreakdownLote> {
  const accessToken = await getAccessToken();
  return fetchApi<BreakdownLote>(`/lotes/${loteId}/breakdown`, { accessToken: accessToken ?? undefined });
}

/** Pode nao existir Pagamento ainda (404 RECURSO_NAO_ENCONTRADO) -- a
 * pagina trata `null` como "sem pagamento registrado", nao como erro. */
export async function buscarPagamento(loteId: string): Promise<Pagamento | null> {
  const accessToken = await getAccessToken();
  try {
    return await fetchApi<Pagamento>(`/lotes/${loteId}/pagamento`, { accessToken: accessToken ?? undefined });
  } catch (err) {
    if (err instanceof ApiError && err.code === "RECURSO_NAO_ENCONTRADO") {
      return null;
    }
    throw err;
  }
}
