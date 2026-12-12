import { proxySse } from "@/lib/eventos-proxy";

export async function GET() {
  return proxySse("fornecedor");
}
