"use server";

import { redirect } from "next/navigation";
import { ApiError, fetchApi } from "./api";
import { mensagemAmigavel } from "./erros";
import { getAccessToken } from "./auth/session";

export type TransicaoLoteState = { error: string } | undefined;

// PARTE 4 (A): as 6 transicoes de Lote que o fornecedor aciona
// (confirmar/recusar/fechar/despachar/entregar/marcarNaoDespachado --
// todas POST /lotes/:id/<acao> no backend, @Roles('FORNECEDOR')). Mesmo
// padrao de lotes-actions.ts#aderir -- useActionState: erro (inclusive
// 429, via ApiError.code === 'RATE_LIMIT') fica so na tela, sem
// redirect; sucesso redireciona pro detalhe do lote, que busca o status
// fresco do backend e por isso "mostra o estado resultante" sem
// precisar guardar nenhum estado local. Antes (confirmarLote/recusarLote)
// o erro era ignorado de proposito e sempre redirecionava -- corrigido
// aqui pra tratar erro/429 de verdade, como o resto do app ja faz.
async function chamarTransicao(caminho: string, loteId: string): Promise<TransicaoLoteState> {
  const accessToken = await getAccessToken();
  try {
    await fetchApi(`/lotes/${loteId}/${caminho}`, { method: "POST", accessToken: accessToken ?? undefined });
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: mensagemAmigavel(err.code) };
    }
    return { error: "Não foi possível completar a ação. Tente novamente." };
  }
  redirect(`/fornecedor/lotes/${loteId}`);
}

export async function confirmarLote(
  loteId: string,
  _state: TransicaoLoteState,
  _formData: FormData,
): Promise<TransicaoLoteState> {
  void _state;
  void _formData;
  return chamarTransicao("confirmar", loteId);
}

export async function recusarLote(
  loteId: string,
  _state: TransicaoLoteState,
  _formData: FormData,
): Promise<TransicaoLoteState> {
  void _state;
  void _formData;
  return chamarTransicao("recusar", loteId);
}

// ABERTO -> FECHADO.
export async function fecharLote(
  loteId: string,
  _state: TransicaoLoteState,
  _formData: FormData,
): Promise<TransicaoLoteState> {
  void _state;
  void _formData;
  return chamarTransicao("fechar", loteId);
}

// FECHADO -> DESPACHADO.
export async function despacharLote(
  loteId: string,
  _state: TransicaoLoteState,
  _formData: FormData,
): Promise<TransicaoLoteState> {
  void _state;
  void _formData;
  return chamarTransicao("despachar", loteId);
}

// DESPACHADO -> ENTREGUE.
export async function entregarLote(
  loteId: string,
  _state: TransicaoLoteState,
  _formData: FormData,
): Promise<TransicaoLoteState> {
  void _state;
  void _formData;
  return chamarTransicao("entregar", loteId);
}

// FECHADO -> CANCELADO (FORNECEDOR_NAO_DESPACHOU).
export async function marcarNaoDespachadoLote(
  loteId: string,
  _state: TransicaoLoteState,
  _formData: FormData,
): Promise<TransicaoLoteState> {
  void _state;
  void _formData;
  return chamarTransicao("marcar-nao-despachado", loteId);
}
