"use server";

import { ApiError, fetchApi } from "./api";
import { mensagemAmigavel } from "./erros";
import { getAccessToken } from "./auth/session";
import type { ResultadoVerificacaoAuditoria } from "./types";

export type VerificarAuditoriaState = { resultado: ResultadoVerificacaoAuditoria } | { error: string } | undefined;

// GET /admin/auditoria/verificar (E6, AuditoriaController) -- so ADMIN.
// Server Action em vez de fetch direto no client: accessToken nunca sai
// do servidor (mesmo padrao do resto do app). Assinatura (_state, _formData)
// pra servir de `action` de um <form> sem nenhum campo (useActionState),
// mesmo padrao de AderirForm -- so clicar o botao, sem input nenhum.
export async function verificarAuditoria(
  _state: VerificarAuditoriaState,
  _formData: FormData,
): Promise<VerificarAuditoriaState> {
  void _state;
  void _formData;
  const accessToken = await getAccessToken();
  try {
    const resultado = await fetchApi<ResultadoVerificacaoAuditoria>("/admin/auditoria/verificar", {
      accessToken: accessToken ?? undefined,
    });
    return { resultado };
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: mensagemAmigavel(err.code) };
    }
    return { error: "Não foi possível verificar a cadeia de auditoria. Tente novamente." };
  }
}
