import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Produto } from "@/lib/types";

const CATEGORIA_LABEL: Record<Produto["categoria"], string> = {
  GERAL: "Geral",
  PERECIVEL: "Perecível",
  SENSIVEL: "Sensível",
  ALTO_VALOR: "Alto valor",
};

const formatadorPreco = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function ProdutoCard({ produto }: { produto: Produto }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{produto.name}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        {produto.description && (
          <p className="text-sm text-muted-foreground">{produto.description}</p>
        )}
        <p className="text-sm font-medium">
          {formatadorPreco.format(produto.precoPorUnidade)} / {produto.unidadeComercial}
        </p>
        <p className="text-xs text-muted-foreground">{CATEGORIA_LABEL[produto.categoria]}</p>
        <Link
          href={`/fornecedores/${produto.fornecedorId}`}
          className="block text-xs text-muted-foreground hover:text-foreground"
        >
          Ver perfil do fornecedor
        </Link>
      </CardContent>
    </Card>
  );
}
