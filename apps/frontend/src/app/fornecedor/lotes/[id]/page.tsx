import { notFound } from "next/navigation";
import { exigirSessao } from "@/lib/auth/session";
import { ApiError } from "@/lib/api";
import { buscarLoteFornecedor, buscarRepasse } from "@/lib/fornecedor-lotes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TransicoesLote } from "@/components/fornecedor/transicoes-lote";
import { STATUS_LOTE_LABEL } from "@/lib/lote-labels";

const formatadorMoeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

const STATUS_REPASSE_LABEL: Record<string, string> = {
  AGUARDANDO: "Aguardando liberação",
  LIBERADO: "Liberado",
};

export default async function LoteFornecedorDetalhePage({ params }: { params: Promise<{ id: string }> }) {
  await exigirSessao(["FORNECEDOR"]);
  const { id } = await params;

  let lote;
  try {
    lote = await buscarLoteFornecedor(id);
  } catch (err) {
    if (err instanceof ApiError && err.code === "RECURSO_NAO_ENCONTRADO") {
      notFound();
    }
    throw err;
  }
  const repasse = await buscarRepasse(id);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8">
      <h1 className="text-2xl font-semibold">Detalhe do lote</h1>

      <Card>
        <CardHeader>
          <CardTitle>Status: {STATUS_LOTE_LABEL[lote.status] ?? lote.status}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm">
            Custo total do frete:{" "}
            {lote.totalCost !== null ? formatadorMoeda.format(lote.totalCost) : "ainda não definido"}
          </p>
          {lote.motivoCancelamento && <p className="text-sm">Motivo do cancelamento: {lote.motivoCancelamento}</p>}
          <TransicoesLote loteId={lote.id} status={lote.status} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Repasse</CardTitle>
        </CardHeader>
        <CardContent>
          {repasse ? (
            <>
              <p className="text-sm">Valor total: {formatadorMoeda.format(repasse.valorTotal)}</p>
              <p className="text-sm">Status: {STATUS_REPASSE_LABEL[repasse.status]}</p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhum repasse registrado ainda para este lote.</p>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
