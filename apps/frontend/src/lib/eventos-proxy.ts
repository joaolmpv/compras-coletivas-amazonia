import "server-only";

import { getAccessToken } from "./auth/session";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";

/** E7 (SSE) -- o backend exige `Authorization: Bearer`, mas o navegador
 * NUNCA ve o accessToken (cookie httpOnly) e a API nativa `EventSource`
 * nao aceita headers customizados -- por isso o frontend nao abre a
 * conexao SSE direto no NestJS. Esta funcao roda num Route Handler
 * (servidor), le o cookie e repassa o STREAM de volta pro navegador como
 * proxy, same-origin, sem expor o token.
 *
 * Streaming de verdade (sem buffer): `Response` com `body` de outro
 * `fetch` e um padrao suportado pelo Web Fetch API que o Next.js Route
 * Handler usa nativamente -- o `ReadableStream` so e repassado, nunca
 * lido/esperado por inteiro aqui.
 *
 * Nota de deploy: isto so funciona em runtime Node de verdade (local,
 * `next start`, ou um host que mantenha o processo de pe) -- funcoes
 * serverless com timeout curto (ex. Vercel Functions no plano padrao)
 * cortariam a conexao SSE no meio. Nao e o caso hoje (app roda local /
 * self-hosted), mas vale saber antes de escolher onde hospedar. */
export async function proxySse(caminhoBackend: "comprador" | "fornecedor"): Promise<Response> {
  const token = await getAccessToken();
  if (!token) {
    return new Response("unauthorized", { status: 401 });
  }

  const respostaBackend = await fetch(`${API_URL}/eventos/lotes/${caminhoBackend}`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!respostaBackend.ok || !respostaBackend.body) {
    return new Response("erro ao conectar ao backend", { status: respostaBackend.status || 502 });
  }

  return new Response(respostaBackend.body, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
