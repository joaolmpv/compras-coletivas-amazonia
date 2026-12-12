import Link from "next/link";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cancelarIntencao } from "@/lib/intencoes-actions";
import { STATUS_INTENCAO_LABEL, STATUS_INTENCAO_TOM } from "@/lib/lote-labels";
import type { IntencaoCompra } from "@/lib/types";

const formatadorData = new Intl.DateTimeFormat("pt-BR");

// "Visivelmente mais entendível, pra leigo" -- em vez de só o status crú,
// uma frase curta por estado explicando o que fazer a seguir. CASADA
// (compatibilidade encontrada) é o estado que o comprador mais quer ver;
// o ícone + cor reforça isso de relance, sem precisar ler o texto.
const EXPLICACAO: Record<IntencaoCompra["status"], string> = {
  ATIVA: "Procurando um fornecedor com disponibilidade compatível.",
  CASADA: "Encontramos um fornecedor compatível! Confira em \"Lotes disponíveis\".",
  EXPIRADA: "O prazo passou sem nenhum fornecedor compatível.",
};

const ICONE: Record<IntencaoCompra["status"], typeof CheckCircle2> = {
  ATIVA: Clock,
  CASADA: CheckCircle2,
  EXPIRADA: XCircle,
};

export function IntencaoCard({
  intencao,
  nomeProduto,
  nomeHub,
}: {
  intencao: IntencaoCompra;
  nomeProduto: string;
  nomeHub: string;
}) {
  const Icone = ICONE[intencao.status];

  return (
    <Card className={intencao.status === "CASADA" ? "border-2 border-emerald-300 dark:border-emerald-400/40" : undefined}>
      <CardHeader>
        <CardTitle>{nomeProduto}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <p className="text-sm text-muted-foreground">Hub: {nomeHub}</p>
        <p className="text-sm">Quantidade: {intencao.quantidade}</p>
        <p className="text-sm">Válida até: {formatadorData.format(new Date(intencao.vigenciaFim))}</p>

        <Badge tom={STATUS_INTENCAO_TOM[intencao.status]}>{STATUS_INTENCAO_LABEL[intencao.status]}</Badge>
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Icone className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {EXPLICACAO[intencao.status]}
        </p>

        {intencao.status === "CASADA" && (
          <Link href="/lotes" className="block">
            <Button size="sm" className="mt-1">
              Ver lotes disponíveis
            </Button>
          </Link>
        )}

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
