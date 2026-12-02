import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AderirForm } from "./aderir-form";
import type { LoteDisponivel } from "@/lib/types";

const formatadorPreco = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function LoteDisponivelCard({ lote }: { lote: LoteDisponivel }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{lote.produto.name}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <p className="text-sm text-muted-foreground">
          {lote.hub.name} ({lote.hub.city})
        </p>
        <p className="text-sm font-medium">
          {formatadorPreco.format(lote.produto.precoPorUnidade)} / {lote.produto.unidadeComercial}
        </p>
        <AderirForm loteId={lote.id} />
        <Link href={`/lotes/${lote.id}`} className="text-xs text-muted-foreground hover:text-foreground">
          Ver detalhes e rateio
        </Link>
      </CardContent>
    </Card>
  );
}
