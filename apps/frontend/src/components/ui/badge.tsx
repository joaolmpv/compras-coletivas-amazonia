import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

// Reformulação visual: status (de Lote/Pagamento/Repasse/Intenção) hoje
// aparecia como texto cinza simples em toda tela -- "informação sem
// destaque" era uma queixa real. Badge colorido torna o estado
// reconhecível de relance, sem precisar ler o texto inteiro.
const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
  {
    variants: {
      tom: {
        neutro: "border-border bg-muted text-muted-foreground",
        info: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-400/30 dark:bg-sky-400/10 dark:text-sky-300",
        atencao:
          "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
        sucesso:
          "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300",
        perigo:
          "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300",
      },
    },
    defaultVariants: {
      tom: "neutro",
    },
  },
);

export type TomBadge = VariantProps<typeof badgeVariants>["tom"];

export function Badge({
  className,
  tom,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ tom, className }))} {...props} />;
}
