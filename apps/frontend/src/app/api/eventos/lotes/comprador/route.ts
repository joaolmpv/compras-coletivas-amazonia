import { proxySse } from "@/lib/eventos-proxy";

// Em hospedagem serverless (Vercel), toda função tem um limite de duração
// -- 60s é o máximo permitido no plano Hobby pra funções Node. O stream
// SSE é cortado nesse limite, mas isso é inofensivo: o EventSource do
// navegador reconecta sozinho (comportamento nativo) e
// notificacoes-lote.tsx zera o contador de falhas a cada reconexão bem
// sucedida (evento "open") -- o aviso de "sessão expirada" só aparece
// depois de falhas CONSECUTIVAS sem reconexão, não por esses cortes
// periódicos esperados.
export const maxDuration = 60;

export async function GET() {
  return proxySse("comprador");
}
