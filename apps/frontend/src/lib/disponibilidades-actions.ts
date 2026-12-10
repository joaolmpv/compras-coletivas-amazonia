"use server";

import { redirect } from "next/navigation";
import { ApiError, fetchApi } from "./api";
import { mensagemAmigavel } from "./erros";
import { getAccessToken } from "./auth/session";

export type DisponibilidadeFormState = { error: string } | undefined;

export async function criarDisponibilidade(
  _state: DisponibilidadeFormState,
  formData: FormData,
): Promise<DisponibilidadeFormState> {
  const produtoId = formData.get("produtoId");
  const hubId = formData.get("hubId");
  const quantidadeMinima = formData.get("quantidadeMinima");
  const quantidadeMaxima = formData.get("quantidadeMaxima");
  const prazoMaximoEsperaDias = formData.get("prazoMaximoEsperaDias");

  if (
    typeof produtoId !== "string" ||
    !produtoId ||
    typeof hubId !== "string" ||
    !hubId ||
    typeof quantidadeMinima !== "string" ||
    Number(quantidadeMinima) <= 0 ||
    typeof quantidadeMaxima !== "string" ||
    Number(quantidadeMaxima) <= 0 ||
    typeof prazoMaximoEsperaDias !== "string" ||
    Number(prazoMaximoEsperaDias) <= 0
  ) {
    return { error: "Preencha produto, hub, quantidade mínima/máxima e prazo (todos > 0)." };
  }
  if (Number(quantidadeMinima) > Number(quantidadeMaxima)) {
    return { error: "A quantidade mínima deve ser menor ou igual à máxima." };
  }

  const accessToken = await getAccessToken();
  try {
    await fetchApi("/disponibilidades", {
      method: "POST",
      accessToken: accessToken ?? undefined,
      body: {
        produtoId,
        hubId,
        quantidadeMinima: Number(quantidadeMinima),
        quantidadeMaxima: Number(quantidadeMaxima),
        prazoMaximoEsperaDias: Number(prazoMaximoEsperaDias),
      },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: mensagemAmigavel(err.code) };
    }
    return { error: "Não foi possível criar a disponibilidade. Tente novamente." };
  }

  redirect("/fornecedor/disponibilidades");
}

// Sem DELETE (ver nota no backend, disponibilidades.controller.ts): "remover"
// e sempre encerrar a vigencia agora, preservando o historico.
export async function encerrarVigencia(id: string): Promise<void> {
  const accessToken = await getAccessToken();
  try {
    await fetchApi(`/disponibilidades/${id}`, {
      method: "PATCH",
      accessToken: accessToken ?? undefined,
      body: { vigenciaFim: new Date().toISOString() },
    });
  } catch {
    // ignorado de proposito -- mesmo padrao de cancelarIntencao.
  }
  redirect("/fornecedor/disponibilidades");
}
