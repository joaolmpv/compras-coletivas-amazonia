"use server";

import { redirect } from "next/navigation";
import { ApiError, fetchApi } from "../api";
import type { TokensResponse } from "../types";
import { clearSessionCookies, getRefreshToken, setSessionCookies } from "./session";

export type AuthFormState = { error: string } | undefined;

const MENSAGENS_ERRO: Record<string, string> = {
  CREDENCIAIS_INVALIDAS: "E-mail ou senha incorretos.",
  EMAIL_JA_CADASTRADO: "Já existe uma conta com este e-mail ou documento.",
  VALIDACAO: "Verifique os dados informados.",
};

function mensagemAmigavel(code: string): string {
  return MENSAGENS_ERRO[code] ?? "Ocorreu um erro. Tente novamente.";
}

export async function login(_state: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = formData.get("email");
  const senha = formData.get("senha");

  if (typeof email !== "string" || !email || typeof senha !== "string" || !senha) {
    return { error: "Informe e-mail e senha." };
  }

  try {
    const tokens = await fetchApi<TokensResponse>("/auth/login", {
      method: "POST",
      body: { email, senha },
    });
    await setSessionCookies(tokens);
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: mensagemAmigavel(err.code) };
    }
    return { error: "Não foi possível entrar. Tente novamente." };
  }

  redirect("/");
}

export async function registrar(_state: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const papel = formData.get("papel");
  const name = formData.get("name");
  const document = formData.get("document");
  const email = formData.get("email");
  const senha = formData.get("senha");

  if (
    (papel !== "COMPRADOR" && papel !== "FORNECEDOR") ||
    typeof name !== "string" ||
    !name ||
    typeof document !== "string" ||
    !document ||
    typeof email !== "string" ||
    !email ||
    typeof senha !== "string" ||
    senha.length < 8
  ) {
    return { error: "Preencha todos os campos (a senha precisa de pelo menos 8 caracteres)." };
  }

  const endpoint = papel === "COMPRADOR" ? "/auth/cadastro/comprador" : "/auth/cadastro/fornecedor";

  try {
    await fetchApi(endpoint, { method: "POST", body: { name, document, email, senha } });
    // Cadastro nao faz login automatico no backend (devolve so { id }) --
    // loga em seguida pra dar a sensacao de "cadastrou e ja entrou".
    const tokens = await fetchApi<TokensResponse>("/auth/login", {
      method: "POST",
      body: { email, senha },
    });
    await setSessionCookies(tokens);
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: mensagemAmigavel(err.code) };
    }
    return { error: "Não foi possível criar a conta. Tente novamente." };
  }

  redirect("/");
}

export async function logout(): Promise<void> {
  const refreshToken = await getRefreshToken();
  if (refreshToken) {
    try {
      await fetchApi("/auth/logout", { method: "POST", body: { refreshToken } });
    } catch {
      // mesmo se a chamada ao backend falhar, ainda limpa os cookies locais.
    }
  }
  await clearSessionCookies();
  redirect("/login");
}
