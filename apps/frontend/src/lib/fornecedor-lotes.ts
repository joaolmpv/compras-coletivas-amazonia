import { ApiError, fetchApi } from "./api";
import type { Lote, Paginado, Repasse, StatusLote } from "./types";
import { getAccessToken } from "./auth/session";

// GET /lotes (fornecedor, RLS: so os proprios lotes) -- sem include de
// produto/hub (ver apps/backend/src/lotes/lotes.service.ts); a pagina
// resolve os nomes cruzando com GET /produtos?fornecedorId=... e GET /hubs.
export async function listarLotesFornecedor(
  status: StatusLote | undefined,
  page: number,
  pageSize = 20,
): Promise<Paginado<Lote>> {
  const accessToken = await getAccessToken();
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (status) params.set("status", status);
  return fetchApi<Paginado<Lote>>(`/lotes?${params.toString()}`, { accessToken: accessToken ?? undefined });
}

export async function buscarLoteFornecedor(id: string): Promise<Lote> {
  const accessToken = await getAccessToken();
  return fetchApi<Lote>(`/lotes/${id}`, { accessToken: accessToken ?? undefined });
}

export async function buscarRepasse(loteId: string): Promise<Repasse | null> {
  const accessToken = await getAccessToken();
  try {
    return await fetchApi<Repasse>(`/lotes/${loteId}/repasse`, { accessToken: accessToken ?? undefined });
  } catch (err) {
    if (err instanceof ApiError && err.code === "RECURSO_NAO_ENCONTRADO") {
      return null;
    }
    throw err;
  }
}
