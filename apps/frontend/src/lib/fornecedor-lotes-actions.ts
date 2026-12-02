"use server";

import { redirect } from "next/navigation";
import { fetchApi } from "./api";
import { getAccessToken } from "./auth/session";

// Simples (sem useActionState): botoes de confirmar/recusar so aparecem
// pra lote CANDIDATO (ver pagina), sem campo de formulario pra validar.
// Erro de corrida (ex: lote ja confirmado em outra aba) so volta pra
// lista, que reflete o estado real -- mesmo padrao de cancelarIntencao.
export async function confirmarLote(id: string): Promise<void> {
  const accessToken = await getAccessToken();
  try {
    await fetchApi(`/lotes/${id}/confirmar`, { method: "POST", accessToken: accessToken ?? undefined });
  } catch {
    // ignorado de proposito -- ver comentario acima.
  }
  redirect("/fornecedor/lotes");
}

export async function recusarLote(id: string): Promise<void> {
  const accessToken = await getAccessToken();
  try {
    await fetchApi(`/lotes/${id}/recusar`, { method: "POST", accessToken: accessToken ?? undefined });
  } catch {
    // ignorado de proposito -- ver comentario acima.
  }
  redirect("/fornecedor/lotes");
}
