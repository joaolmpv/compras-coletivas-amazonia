import { CheckCircle2, Circle, PackageCheck, PackageX, Truck } from "lucide-react";
import { cn } from "cn";
import type { MotivoCancelamento, StatusLote } from "@/lib/types";
import { MOTIVO_CANCELAMENTO_LABEL, SEQUENCIA_STATUS_LOTE, STATUS_LOTE_LABEL } from "@/lib/lote-labels";

const ETAPA_LABEL_CURTO: Record<string, string> = {
  CANDIDATO: "Formado",
  ABERTO: "Aberto p/ adesão",
  FECHADO: "Fechado",
  DESPACHADO: "Despachado",
  ENTREGUE: "Entregue",
};

/** "Rastreio simulado" do lote -- não existe logística real (ver D-D/
 * LotesService), mas a máquina de estados É real (CANDIDATO→ABERTO→
 * FECHADO→DESPACHADO→ENTREGUE, com ramo CANCELADO a partir de qualquer
 * ponto antes de ENTREGUE). Essa linha do tempo só VISUALIZA o status já
 * existente de forma que leigo entenda de relance "onde isso está" --
 * nenhum dado novo, nenhuma tabela nova. */
export function LinhaDoTempoLote({
  status,
  motivoCancelamento,
}: {
  status: StatusLote;
  motivoCancelamento?: MotivoCancelamento | null;
}) {
  if (status === "CANCELADO") {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-rose-200 bg-rose-50 p-3 dark:border-rose-400/30 dark:bg-rose-400/10">
        <PackageX className="size-5 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden />
        <div>
          <p className="text-sm font-medium text-rose-700 dark:text-rose-300">Pedido cancelado</p>
          {motivoCancelamento && (
            <p className="text-xs text-rose-600/80 dark:text-rose-300/80">
              {MOTIVO_CANCELAMENTO_LABEL[motivoCancelamento] ?? motivoCancelamento}
            </p>
          )}
        </div>
      </div>
    );
  }

  const indiceAtual = SEQUENCIA_STATUS_LOTE.indexOf(status as (typeof SEQUENCIA_STATUS_LOTE)[number]);

  return (
    <ol className="flex flex-col gap-0 sm:flex-row sm:items-start sm:gap-0" aria-label="Progresso do lote">
      {SEQUENCIA_STATUS_LOTE.map((etapa, i) => {
        const concluida = i < indiceAtual;
        const atual = i === indiceAtual;
        const Icone = concluida ? CheckCircle2 : atual ? (i === SEQUENCIA_STATUS_LOTE.length - 1 ? PackageCheck : Truck) : Circle;

        return (
          <li key={etapa} className="flex flex-1 items-start gap-2 sm:flex-col sm:items-center sm:gap-1.5">
            <div className="flex items-center sm:flex-col">
              <Icone
                className={cn(
                  "size-5 shrink-0",
                  concluida && "text-emerald-600 dark:text-emerald-400",
                  atual && "text-primary",
                  !concluida && !atual && "text-muted-foreground/40",
                )}
                aria-hidden
              />
              {i < SEQUENCIA_STATUS_LOTE.length - 1 && (
                <div
                  className={cn(
                    "mx-1.5 hidden h-0.5 flex-1 sm:mx-0 sm:mt-2 sm:block sm:w-10 lg:w-16",
                    concluida ? "bg-emerald-400" : "bg-border",
                  )}
                  aria-hidden
                />
              )}
            </div>
            <span
              className={cn(
                "text-xs leading-tight sm:text-center",
                atual ? "font-semibold text-foreground" : "text-muted-foreground",
              )}
              title={STATUS_LOTE_LABEL[etapa]}
            >
              {ETAPA_LABEL_CURTO[etapa]}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
