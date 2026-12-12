import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LinhaDoTempoLote } from "@/components/lotes/linha-do-tempo-lote";
import type { BreakdownLote, Pagamento } from "@/lib/types";
import { STATUS_LOTE_LABEL, STATUS_LOTE_TOM, STATUS_PAGAMENTO_LABEL, STATUS_PAGAMENTO_TOM } from "@/lib/lote-labels";

const formatadorMoeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

// Criterio OE3: comprador reproduz a conta sozinho -- por isso a soma
// aparece explicita, nao so os valores individuais.
export function BreakdownCard({ breakdown, pagamento }: { breakdown: BreakdownLote; pagamento: Pagamento | null }) {
  const somaCostShare =
    (breakdown.minhaLinha?.costShare ?? 0) +
    breakdown.outrosParticipantes.reduce((acc, p) => acc + (p.costShare ?? 0), 0);

  return (
    <div className="flex flex-col gap-4">
      {breakdown.status && <LinhaDoTempoLote status={breakdown.status} />}

      <Card>
        <CardHeader>
          <CardTitle>Rateio deste lote</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="flex items-center gap-2 text-sm">
            Status do lote:{" "}
            {breakdown.status ? (
              <Badge tom={STATUS_LOTE_TOM[breakdown.status]}>{STATUS_LOTE_LABEL[breakdown.status] ?? breakdown.status}</Badge>
            ) : (
              "—"
            )}
          </p>
          <p className="text-sm">
            Custo total do frete:{" "}
            <span className="font-semibold text-foreground">
              {breakdown.totalCost !== null ? formatadorMoeda.format(breakdown.totalCost) : "ainda não definido"}
            </span>
          </p>

          {breakdown.minhaLinha ? (
            <div className="rounded-lg border-2 border-primary/30 bg-primary/5 p-3">
              <p className="text-sm font-semibold text-primary">Minha parte</p>
              <div className="mt-1 grid grid-cols-3 gap-2 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Quantidade</p>
                  <p className="font-medium">{breakdown.minhaLinha.quantidade}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Volume</p>
                  <p className="font-medium">{breakdown.minhaLinha.volumeM3.toFixed(3)} m³</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Custo</p>
                  <p className="font-semibold">
                    {breakdown.minhaLinha.costShare !== null ? formatadorMoeda.format(breakdown.minhaLinha.costShare) : "—"}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Você ainda não aderiu a este lote.</p>
          )}

          {breakdown.outrosParticipantes.length > 0 && (
            <div>
              <p className="text-sm font-medium">Outros participantes ({breakdown.outrosParticipantes.length})</p>
              <ul className="list-inside list-disc text-sm text-muted-foreground">
                {breakdown.outrosParticipantes.map((p, i) => (
                  <li key={i}>
                    Quantidade {p.quantidade} ({p.volumeM3.toFixed(3)} m³) —{" "}
                    {p.costShare !== null ? formatadorMoeda.format(p.costShare) : "—"}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {breakdown.totalCost !== null && (
            <p className="border-t pt-2 text-sm">
              Soma de todas as partes: <span className="font-medium">{formatadorMoeda.format(somaCostShare)}</span>{" "}
              <span className="text-muted-foreground">(deve ser igual ao custo total acima)</span>
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Meu pagamento</CardTitle>
        </CardHeader>
        <CardContent>
          {pagamento ? (
            <div className="flex items-center justify-between">
              <Badge tom={STATUS_PAGAMENTO_TOM[pagamento.status]}>{STATUS_PAGAMENTO_LABEL[pagamento.status]}</Badge>
              <span className="text-lg font-semibold">{formatadorMoeda.format(pagamento.valor)}</span>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhum pagamento registrado ainda para este lote.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
