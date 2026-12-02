import { fetchApi } from "./api";
import type { IntencaoCompra, Paginado } from "./types";
import { getAccessToken } from "./auth/session";

export async function listarIntencoes(page: number, pageSize = 20): Promise<Paginado<IntencaoCompra>> {
  const accessToken = await getAccessToken();
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  return fetchApi<Paginado<IntencaoCompra>>(`/intencoes?${params.toString()}`, {
    accessToken: accessToken ?? undefined,
  });
}
