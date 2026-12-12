import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, type TomBadge } from "@/components/ui/badge";
import type { Produto } from "@/lib/types";

const CATEGORIA_LABEL: Record<Produto["categoria"], string> = {
  GERAL: "Geral",
  PERECIVEL: "Perecível",
  SENSIVEL: "Sensível",
  ALTO_VALOR: "Alto valor",
};

const CATEGORIA_TOM: Record<Produto["categoria"], TomBadge> = {
  GERAL: "neutro",
  PERECIVEL: "atencao",
  SENSIVEL: "perigo",
  ALTO_VALOR: "info",
};

const formatadorPreco = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function ProdutoCard({ produto }: { produto: Produto }) {
  return (
    <Card className="transition-shadow hover:shadow-md">
      <CardHeader>
        <CardTitle>{produto.name}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {produto.description && (
          <p className="text-sm text-muted-foreground">{produto.description}</p>
        )}
        <p className="text-base font-semibold text-primary">
          {formatadorPreco.format(produto.precoPorUnidade)} <span className="text-sm font-normal text-muted-foreground">/ {produto.unidadeComercial}</span>
        </p>
        <Badge tom={CATEGORIA_TOM[produto.categoria]}>{CATEGORIA_LABEL[produto.categoria]}</Badge>
        <Link
          href={`/fornecedores/${produto.fornecedorId}`}
          className="block text-xs text-muted-foreground hover:text-primary"
        >
          Ver perfil do fornecedor →
        </Link>
      </CardContent>
    </Card>
  );
}
