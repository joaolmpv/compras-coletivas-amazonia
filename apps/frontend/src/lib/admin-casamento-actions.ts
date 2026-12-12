"use server";

import { revalidatePath } from "next/cache";
import { ApiError, fetchApi } from "./api";
import { mensagemAmigavel } from "./erros";
import { getAccessToken } from "./auth/session";
import type { ResultadoCasamento } from "./types";

export type ExecutarCasamentoState = { resultado: ResultadoCasamento } | { error: string } | undefined;

// POST /admin/casamento/executar (E5, CasamentoController) -- so ADMIN.
// Disparo manual do job que ja roda via @Cron(EVERY_HOUR) sozinho --
// util pra demo (nao esperar a hora virar) e pra mostrar na defesa que
// o casamento IntencaoCompra x DisponibilidadeFornecedor e um job real,
// nao so uma crenca. Mesmo padrao de verificarAuditoria (form sem
// nenhum campo, so o botao).
export async function executarCasamento(
  _state: ExecutarCasamentoState,
  _formData: FormData,
): Promise<ExecutarCasamentoState> {
  void _state;
  void _formData;
  const accessToken = await getAccessToken();
  try {
    const resultado = await fetchApi<ResultadoCasamento>("/admin/casamento/executar", {
      method: "POST",
      accessToken: accessToken ?? undefined,
    });
    // Lotes CANDIDATO novos devem aparecer na lista desta mesma pagina
    // sem precisar de F5 manual.
    revalidatePath("/admin");
    return { resultado };
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: mensagemAmigavel(err.code) };
    }
    return { error: "Não foi possível executar o job de casamento. Tente novamente." };
  }
}
