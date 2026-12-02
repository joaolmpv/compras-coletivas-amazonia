"use server";

import { redirect } from "next/navigation";
import { ApiError, fetchApi } from "./api";
import { mensagemAmigavel } from "./erros";
import { getAccessToken } from "./auth/session";

export type IntencaoFormState = { error: string } | undefined;

export async function criarIntencao(
  _state: IntencaoFormState,
  formData: FormData,
): Promise<IntencaoFormState> {
  const produtoId = formData.get("produtoId");
  const hubId = formData.get("hubId");
  const quantidade = formData.get("quantidade");
  const vigenciaFim = formData.get("vigenciaFim");

  if (
    typeof produtoId !== "string" ||
    !produtoId ||
    typeof hubId !== "string" ||
    !hubId ||
    typeof quantidade !== "string" ||
    !quantidade ||
    Number(quantidade) <= 0 ||
    typeof vigenciaFim !== "string" ||
    !vigenciaFim
  ) {
    return { error: "Preencha produto, hub, quantidade (> 0) e prazo." };
  }

  const accessToken = await getAccessToken();
  try {
    await fetchApi("/intencoes", {
      method: "POST",
      accessToken: accessToken ?? undefined,
      body: {
        produtoId,
        hubId,
        quantidade: Number(quantidade),
        vigenciaFim: new Date(vigenciaFim).toISOString(),
      },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: mensagemAmigavel(err.code) };
    }
    return { error: "Não foi possível registrar a intenção. Tente novamente." };
  }

  redirect("/intencoes");
}

// Chamada via bind (cancelarIntencao.bind(null, id)) -- ver guia oficial
// "Passing additional arguments" (node_modules/next/dist/docs/01-app/
// 02-guides/forms.md). Sem useActionState: botao simples, sem campo pra
// validar -- erro de corrida (ex: intencao ja CASADA) so volta pra lista,
// que vai refletir o estado real.
export async function cancelarIntencao(id: string): Promise<void> {
  const accessToken = await getAccessToken();
  try {
    await fetchApi(`/intencoes/${id}`, { method: "DELETE", accessToken: accessToken ?? undefined });
  } catch {
    // ignorado de proposito -- ver comentario acima.
  }
  redirect("/intencoes");
}
