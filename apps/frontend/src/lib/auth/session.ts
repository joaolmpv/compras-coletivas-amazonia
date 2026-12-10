import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Principal, PapelUsuario, TokensResponse } from "../types";

const ACCESS_TOKEN_COOKIE = "accessToken";
const REFRESH_TOKEN_COOKIE = "refreshToken";

// Mesmo TTL do backend (JWT_EXPIRES_IN / JWT_REFRESH_EXPIRES_IN, ver
// apps/backend/.env) -- o cookie expira junto com o token que ele guarda.
const ACCESS_TOKEN_MAX_AGE = 15 * 60;
const REFRESH_TOKEN_MAX_AGE = 7 * 24 * 60 * 60;

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};

export async function setSessionCookies(tokens: TokensResponse): Promise<void> {
  const store = await cookies();
  store.set(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    ...COOKIE_OPTIONS,
    maxAge: ACCESS_TOKEN_MAX_AGE,
  });
  store.set(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
    ...COOKIE_OPTIONS,
    maxAge: REFRESH_TOKEN_MAX_AGE,
  });
}

export async function clearSessionCookies(): Promise<void> {
  const store = await cookies();
  store.delete(ACCESS_TOKEN_COOKIE);
  store.delete(REFRESH_TOKEN_COOKIE);
}

export async function getAccessToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(ACCESS_TOKEN_COOKIE)?.value ?? null;
}

export async function getRefreshToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(REFRESH_TOKEN_COOKIE)?.value ?? null;
}

/** So DECODIFICA o payload do JWT (sub/role/perfilId) -- nunca verifica
 * assinatura aqui. Seguro pra exibicao ("logado como X" na navbar) porque
 * o cookie e httpOnly e so e escrito pelo nosso proprio servidor, logo
 * depois do backend confirmar o login/cadastro -- qualquer decisao de
 * autorizacao de verdade continua sendo feita pelo NestJS
 * (RlsInterceptor/JwtAuthGuard) quando o token e enviado como Bearer. */
function decodeAccessToken(token: string): Principal | null {
  try {
    const payloadBase64 = token.split(".")[1];
    const json = Buffer.from(payloadBase64, "base64url").toString("utf-8");
    const payload = JSON.parse(json) as Principal & { exp?: number };

    if (payload.exp !== undefined && payload.exp * 1000 < Date.now()) {
      // Expirado -- tratado como deslogado. Sem refresh automatico ainda
      // (nenhuma pagina do F1 depende de dado autenticado do backend);
      // fica pra quando o F2 trouxer paineis protegidos.
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

export async function getSession(): Promise<Principal | null> {
  const token = await getAccessToken();
  if (!token) return null;
  return decodeAccessToken(token);
}

/** F2: paginas de dashboard (comprador/fornecedor) exigem sessao com um
 * dos papeis informados -- sem isso, manda pro login. Usado no topo de
 * cada Server Component de pagina protegida, nunca so pra decidir o que
 * RENDERIZAR (a autorizacao de verdade continua sendo o JwtAuthGuard/
 * RolesGuard do backend quando o accessToken e enviado como Bearer). */
export async function exigirSessao(papeisPermitidos: readonly PapelUsuario[]): Promise<Principal> {
  const session = await getSession();
  if (!session || !papeisPermitidos.includes(session.role)) {
    redirect("/login");
  }
  return session;
}
