import { notFound } from "next/navigation";
import { exigirSessao } from "@/lib/auth/session";
import { ApiError } from "@/lib/api";
import { buscarLoteFornecedor, buscarRepasse } from "@/lib/fornecedor-lotes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { TransicoesLote } from "@/components/fornecedor/transicoes-lote";
import { LinhaDoTempoLote } from "@/components/lotes/linha-do-tempo-lote";
import {
  MOTIVO_CANCELAMENTO_LABEL,
  STATUS_LOTE_LABEL,
  STATUS_LOTE_TOM,
  STATUS_REPASSE_LABEL,
  STATUS_REPASSE_TOM,
} from "@/lib/lote-labels";

const formatadorMoeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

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
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <div>
        <h1 className="text-2xl font-semibold">Detalhe do lote</h1>
        <Badge tom={STATUS_LOTE_TOM[lote.status]} className="mt-1">
          {STATUS_LOTE_LABEL[lote.status] ?? lote.status}
        </Badge>
      </div>

      <LinhaDoTempoLote status={lote.status} motivoCancelamento={lote.motivoCancelamento} />

      <Card>
        <CardHeader>
          <CardTitle>Ações e custo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm">
            Custo total do frete:{" "}
            <span className="font-semibold text-foreground">
              {lote.totalCost !== null ? formatadorMoeda.format(lote.totalCost) : "ainda não definido"}
            </span>
          </p>
          {lote.motivoCancelamento && (
            <p className="text-sm text-muted-foreground">
              Motivo do cancelamento: {MOTIVO_CANCELAMENTO_LABEL[lote.motivoCancelamento] ?? lote.motivoCancelamento}
            </p>
          )}
          <TransicoesLote loteId={lote.id} status={lote.status} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Repasse</CardTitle>
        </CardHeader>
        <CardContent>
          {repasse ? (
            <div className="flex items-center justify-between">
              <Badge tom={STATUS_REPASSE_TOM[repasse.status]}>{STATUS_REPASSE_LABEL[repasse.status]}</Badge>
              <span className="text-lg font-semibold">{formatadorMoeda.format(repasse.valorTotal)}</span>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhum repasse registrado ainda para este lote.</p>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
