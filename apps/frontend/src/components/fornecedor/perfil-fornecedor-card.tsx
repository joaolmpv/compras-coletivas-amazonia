import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Fornecedor } from "@/lib/types";

const formatadorMedia = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

export function PerfilFornecedorCard({
  fornecedor,
  mediaRating,
  totalAvaliacoes,
}: {
  fornecedor: Fornecedor;
  mediaRating: number | null;
  totalAvaliacoes: number;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{fornecedor.name}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        <p className="text-sm">
          Avaliação média:{" "}
          {mediaRating !== null ? (
            <span className="font-medium">
              {formatadorMedia.format(mediaRating)} / 5 ({totalAvaliacoes}{" "}
              {totalAvaliacoes === 1 ? "avaliação" : "avaliações"})
            </span>
          ) : (
            "sem avaliações ainda"
          )}
        </p>
        <p className="text-sm text-muted-foreground">
          Índice de reputação (análise de sentimento + métricas operacionais):{" "}
          {fornecedor.reputationScore !== null ? fornecedor.reputationScore.toFixed(2) : "ainda não calculado"}
        </p>
      </CardContent>
    </Card>
  );
}
