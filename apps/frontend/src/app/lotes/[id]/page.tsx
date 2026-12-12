import { notFound } from "next/navigation";
import { exigirSessao } from "@/lib/auth/session";
import { ApiError } from "@/lib/api";
import { buscarBreakdown, buscarPagamento } from "@/lib/lotes";
import { BreakdownCard } from "@/components/lotes/breakdown-card";

export default async function LoteDetalhePage({ params }: { params: Promise<{ id: string }> }) {
  await exigirSessao(["COMPRADOR"]);
  const { id } = await params;

  // RECURSO_NAO_ENCONTRADO cobre tanto "lote nao existe" quanto "comprador
  // nao participa deste lote" (fn_breakdown_lote e fail-closed) -- os dois
  // casos viram 404 pro usuario, sem distincao (mesmo padrao do backend).
  let breakdown;
  try {
    breakdown = await buscarBreakdown(id);
  } catch (err) {
    if (err instanceof ApiError && err.code === "RECURSO_NAO_ENCONTRADO") {
      notFound();
    }
    throw err;
  }
  const pagamento = await buscarPagamento(id);

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">Detalhe do lote</h1>
      <BreakdownCard breakdown={breakdown} pagamento={pagamento} />
    </main>
  );
}
