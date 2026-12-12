import { proxySse } from "@/lib/eventos-proxy";

// Ver comentário em .../comprador/route.ts -- mesmo motivo.
export const maxDuration = 60;

export async function GET() {
  return proxySse("fornecedor");
}
