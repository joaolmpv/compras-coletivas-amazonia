"use server";

import { redirect } from "next/navigation";
import { ApiError, fetchApi } from "./api";
import { mensagemAmigavel } from "./erros";
import { getAccessToken } from "./auth/session";

export type AderirFormState = { error: string } | undefined;

export async function aderir(
  loteId: string,
  _state: AderirFormState,
  formData: FormData,
): Promise<AderirFormState> {
  const quantidade = formData.get("quantidade");
  if (typeof quantidade !== "string" || !quantidade || Number(quantidade) <= 0) {
    return { error: "Informe uma quantidade válida (maior que zero)." };
  }

  const accessToken = await getAccessToken();
  try {
    await fetchApi(`/lotes/${loteId}/aderir`, {
      method: "POST",
      accessToken: accessToken ?? undefined,
      body: { quantidade: Number(quantidade) },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: mensagemAmigavel(err.code) };
    }
    return { error: "Não foi possível aderir a este lote. Tente novamente." };
  }

  redirect(`/lotes/${loteId}`);
}
