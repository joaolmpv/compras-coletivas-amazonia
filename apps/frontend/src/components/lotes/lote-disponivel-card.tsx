import Link from "next/link";
import { MapPin } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AderirForm } from "./aderir-form";
import type { LoteDisponivel } from "@/lib/types";

const formatadorPreco = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function LoteDisponivelCard({ lote }: { lote: LoteDisponivel }) {
  return (
    <Card className="border-2 border-sky-200 dark:border-sky-400/30">
      <CardHeader>
        <CardTitle>{lote.produto.name}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <Badge tom="info">Aberto para adesão</Badge>
        <p className="flex items-center gap-1 text-sm text-muted-foreground">
          <MapPin className="size-3.5 shrink-0" aria-hidden />
          {lote.hub.name} ({lote.hub.city})
        </p>
        <p className="text-base font-semibold text-primary">
          {formatadorPreco.format(lote.produto.precoPorUnidade)}{" "}
          <span className="text-sm font-normal text-muted-foreground">/ {lote.produto.unidadeComercial}</span>
        </p>
        <AderirForm loteId={lote.id} />
        <Link href={`/lotes/${lote.id}`} className="block text-xs text-muted-foreground hover:text-primary">
          Ver detalhes e rateio →
        </Link>
      </CardContent>
    </Card>
  );
}
