import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { encerrarVigencia } from "@/lib/disponibilidades-actions";
import type { DisponibilidadeFornecedor } from "@/lib/types";

export function DisponibilidadeRow({
  disponibilidade,
  nomeProduto,
  nomeHub,
}: {
  disponibilidade: DisponibilidadeFornecedor;
  nomeProduto: string;
  nomeHub: string;
}) {
  const vigente = disponibilidade.vigenciaFim === null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{nomeProduto}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        <p className="text-sm text-muted-foreground">{nomeHub}</p>
        <p className="text-sm">
          Mínimo {disponibilidade.quantidadeMinima} / máximo {disponibilidade.quantidadeMaxima}
        </p>
        <p className="text-sm">Prazo máximo de espera: {disponibilidade.prazoMaximoEsperaDias} dias</p>
        <p className="text-xs text-muted-foreground">{vigente ? "Vigente" : "Vigência encerrada"}</p>
        {vigente && (
          <form action={encerrarVigencia.bind(null, disponibilidade.id)} className="pt-2">
            <Button type="submit" variant="destructive" size="sm">
              Encerrar vigência
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
