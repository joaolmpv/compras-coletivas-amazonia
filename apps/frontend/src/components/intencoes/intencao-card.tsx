import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cancelarIntencao } from "@/lib/intencoes-actions";
import type { IntencaoCompra } from "@/lib/types";

const STATUS_LABEL: Record<IntencaoCompra["status"], string> = {
  ATIVA: "Ativa",
  EXPIRADA: "Expirada",
  CASADA: "Casada (lote formado)",
};

const formatadorData = new Intl.DateTimeFormat("pt-BR");

export function IntencaoCard({
  intencao,
  nomeProduto,
  nomeHub,
}: {
  intencao: IntencaoCompra;
  nomeProduto: string;
  nomeHub: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{nomeProduto}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        <p className="text-sm text-muted-foreground">Hub: {nomeHub}</p>
        <p className="text-sm">Quantidade: {intencao.quantidade}</p>
        <p className="text-sm">Válida até: {formatadorData.format(new Date(intencao.vigenciaFim))}</p>
        <p className="text-xs text-muted-foreground">{STATUS_LABEL[intencao.status]}</p>
        {intencao.status === "ATIVA" && (
          <form action={cancelarIntencao.bind(null, intencao.id)} className="pt-2">
            <Button type="submit" variant="destructive" size="sm">
              Cancelar
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
