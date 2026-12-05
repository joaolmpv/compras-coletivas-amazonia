"use server";

import { redirect } from "next/navigation";
import { ApiError, fetchApi } from "./api";
import { mensagemAmigavel } from "./erros";
import { getAccessToken } from "./auth/session";

export type AvaliacaoFormState = { error: string } | undefined;

export async function criarAvaliacao(
  pedidoLoteId: string,
  _state: AvaliacaoFormState,
  formData: FormData,
): Promise<AvaliacaoFormState> {
  const rating = formData.get("rating");
  const comment = formData.get("comment");

  if (typeof rating !== "string" || !rating || Number(rating) < 1 || Number(rating) > 5) {
    return { error: "Escolha uma nota de 1 a 5 estrelas." };
  }

  const accessToken = await getAccessToken();
  try {
    await fetchApi("/avaliacoes", {
      method: "POST",
      accessToken: accessToken ?? undefined,
      body: {
        pedidoLoteId,
        rating: Number(rating),
        comment: typeof comment === "string" && comment.trim() ? comment.trim() : undefined,
      },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: mensagemAmigavel(err.code) };
    }
    return { error: "Não foi possível registrar a avaliação. Tente novamente." };
  }

  redirect("/pedidos");
}
