import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { BreakdownLote, Pagamento } from "@/lib/types";

const formatadorMoeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

const STATUS_LOTE_LABEL: Record<string, string> = {
  CANDIDATO: "Candidato (aguardando confirmação do fornecedor)",
  ABERTO: "Aberto",
  FECHADO: "Fechado",
  DESPACHADO: "Despachado",
  ENTREGUE: "Entregue",
  CANCELADO: "Cancelado",
};

const STATUS_PAGAMENTO_LABEL: Record<string, string> = {
  PENDENTE: "Pendente",
  RETIDO: "Retido (em garantia)",
  LIBERADO: "Liberado",
  REEMBOLSADO: "Reembolsado",
  EXPIRADO: "Expirado",
};

// Criterio OE3: comprador reproduz a conta sozinho -- por isso a soma
// aparece explicita, nao so os valores individuais.
export function BreakdownCard({ breakdown, pagamento }: { breakdown: BreakdownLote; pagamento: Pagamento | null }) {
  const somaCostShare =
    (breakdown.minhaLinha?.costShare ?? 0) +
    breakdown.outrosParticipantes.reduce((acc, p) => acc + (p.costShare ?? 0), 0);

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Rateio deste lote</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm">
            Status do lote: <span className="font-medium">{STATUS_LOTE_LABEL[breakdown.status ?? ""] ?? breakdown.status}</span>
          </p>
          <p className="text-sm">
            Custo total do frete:{" "}
            <span className="font-medium">
              {breakdown.totalCost !== null ? formatadorMoeda.format(breakdown.totalCost) : "ainda não definido"}
            </span>
          </p>

          {breakdown.minhaLinha ? (
            <div className="rounded-lg bg-muted/50 p-3">
              <p className="text-sm font-medium">Minha parte</p>
              <p className="text-sm">Quantidade: {breakdown.minhaLinha.quantidade}</p>
              <p className="text-sm">Volume: {breakdown.minhaLinha.volumeM3.toFixed(3)} m³</p>
              <p className="text-sm">
                Custo: {breakdown.minhaLinha.costShare !== null ? formatadorMoeda.format(breakdown.minhaLinha.costShare) : "—"}
              </p>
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
            <>
              <p className="text-sm">
                Status: <span className="font-medium">{STATUS_PAGAMENTO_LABEL[pagamento.status]}</span>
              </p>
              <p className="text-sm">Valor: {formatadorMoeda.format(pagamento.valor)}</p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhum pagamento registrado ainda para este lote.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
