import { fetchApi } from "./api";
import type { DisponibilidadeFornecedor, Paginado } from "./types";
import { getAccessToken } from "./auth/session";

// GET /disponibilidades (fornecedor, RLS: so as proprias) -- sem include
// de produto/hub (ver apps/backend/src/catalogo/disponibilidades.service.ts);
// a pagina resolve os nomes cruzando com GET /produtos?fornecedorId=... e
// GET /hubs, mesmo padrao de fornecedor-lotes.ts.
export async function listarDisponibilidades(
  page: number,
  pageSize = 20,
): Promise<Paginado<DisponibilidadeFornecedor>> {
  const accessToken = await getAccessToken();
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  return fetchApi<Paginado<DisponibilidadeFornecedor>>(`/disponibilidades?${params.toString()}`, {
    accessToken: accessToken ?? undefined,
  });
}
