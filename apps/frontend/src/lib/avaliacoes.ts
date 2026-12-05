import { fetchApi } from "./api";
import type { ListaAvaliacoesPublica } from "./types";

// GET /avaliacoes e publico (ver apps/backend/src/avaliacoes/
// avaliacoes.controller.ts) -- sem accessToken. "Historico de avaliacoes
// publicas" (F3, roadmap): qualquer um ve as avaliacoes de um fornecedor.
export async function listarAvaliacoesPublicas(
  fornecedorId: string,
  page: number,
  pageSize = 10,
): Promise<ListaAvaliacoesPublica> {
  const params = new URLSearchParams({
    fornecedorId,
    page: String(page),
    pageSize: String(pageSize),
  });
  return fetchApi<ListaAvaliacoesPublica>(`/avaliacoes?${params.toString()}`);
}
