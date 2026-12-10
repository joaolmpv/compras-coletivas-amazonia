const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";

/** Espelha o envelope de erro do backend ({ error: { code, message,
 * details } }, ver apps/backend/src/common/app-exception.ts) -- os
 * chamadores podem checar `code` pra decidir a mensagem certa pro
 * usuario, em vez de so mostrar statusText. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type FetchApiOptions = Omit<RequestInit, "body"> & {
  accessToken?: string;
  body?: unknown;
};

/** So chamado do lado do servidor (Server Actions / Server Components /
 * Route Handlers) -- nunca do navegador. `accessToken`, quando informado,
 * vai como header Authorization; quem le o cookie e chama isso e
 * lib/auth/session.ts. */
export async function fetchApi<T>(endpoint: string, options: FetchApiOptions = {}): Promise<T> {
  const { accessToken, headers, body, ...rest } = options;

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  if (!response.ok) {
    const corpo: { error?: { code?: string; message?: string } } | null = await response
      .json()
      .catch(() => null);
    throw new ApiError(
      response.status,
      corpo?.error?.code ?? "ERRO_DESCONHECIDO",
      corpo?.error?.message ?? "Erro inesperado ao comunicar com a API.",
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json();
}
