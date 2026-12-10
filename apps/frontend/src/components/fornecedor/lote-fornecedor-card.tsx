import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { confirmarLote, recusarLote } from "@/lib/fornecedor-lotes-actions";
import type { Lote } from "@/lib/types";

const STATUS_LABEL: Record<Lote["status"], string> = {
  CANDIDATO: "Candidato (aguardando sua confirmação)",
  ABERTO: "Aberto",
  FECHADO: "Fechado",
  DESPACHADO: "Despachado",
  ENTREGUE: "Entregue",
  CANCELADO: "Cancelado",
};

export function LoteFornecedorCard({
  lote,
  nomeProduto,
  nomeHub,
}: {
  lote: Lote;
  nomeProduto: string;
  nomeHub: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{nomeProduto}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <p className="text-sm text-muted-foreground">{nomeHub}</p>
        <p className="text-xs text-muted-foreground">{STATUS_LABEL[lote.status]}</p>

        {lote.status === "CANDIDATO" && (
          <div className="flex gap-2 pt-1">
            <form action={confirmarLote.bind(null, lote.id)}>
              <Button type="submit" size="sm">
                Confirmar
              </Button>
            </form>
            <form action={recusarLote.bind(null, lote.id)}>
              <Button type="submit" variant="destructive" size="sm">
                Recusar
              </Button>
            </form>
          </div>
        )}

        <Link href={`/fornecedor/lotes/${lote.id}`} className="block text-xs text-muted-foreground hover:text-foreground">
          Ver detalhes e repasse
        </Link>
      </CardContent>
    </Card>
  );
}
