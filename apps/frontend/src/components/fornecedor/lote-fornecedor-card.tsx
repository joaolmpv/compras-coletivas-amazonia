"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { confirmarLote, recusarLote } from "@/lib/fornecedor-lotes-actions";
import { STATUS_LOTE_LABEL, STATUS_LOTE_TOM } from "@/lib/lote-labels";
import type { Lote } from "@/lib/types";

// PARTE 4 (A): acao rapida de confirmar/recusar direto na lista (momento
// mais sensivel ao tempo -- o fornecedor decide assim que o CANDIDATO
// aparece). As demais transicoes (fechar/despachar/entregar/marcar nao
// despachado) ficam so na tela de detalhe (ver fornecedor/lotes/[id]),
// que ja mostra repasse/custo junto -- contexto mais rico pra uma
// decisao que normalmente nao e tao urgente quanto confirmar/recusar.
export function LoteFornecedorCard({
  lote,
  nomeProduto,
  nomeHub,
}: {
  lote: Lote;
  nomeProduto: string;
  nomeHub: string;
}) {
  const [estadoConfirmar, acaoConfirmar, confirmando] = useActionState(confirmarLote.bind(null, lote.id), undefined);
  const [estadoRecusar, acaoRecusar, recusando] = useActionState(recusarLote.bind(null, lote.id), undefined);

  return (
    <Card className={lote.status === "CANDIDATO" ? "border-2 border-amber-300 dark:border-amber-400/40" : undefined}>
      <CardHeader>
        <CardTitle>{nomeProduto}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <p className="text-sm text-muted-foreground">{nomeHub}</p>
        <Badge tom={STATUS_LOTE_TOM[lote.status]}>{STATUS_LOTE_LABEL[lote.status] ?? lote.status}</Badge>

        {lote.status === "CANDIDATO" && (
          <div className="flex flex-col gap-2 pt-1">
            <div className="flex gap-2">
              <form action={acaoConfirmar}>
                <Button type="submit" size="sm" disabled={confirmando}>
                  {confirmando ? "Confirmando..." : "Confirmar"}
                </Button>
              </form>
              <form action={acaoRecusar}>
                <Button type="submit" variant="destructive" size="sm" disabled={recusando}>
                  {recusando ? "Recusando..." : "Recusar"}
                </Button>
              </form>
            </div>
            {estadoConfirmar?.error && <p className="text-xs text-destructive">{estadoConfirmar.error}</p>}
            {estadoRecusar?.error && <p className="text-xs text-destructive">{estadoRecusar.error}</p>}
          </div>
        )}

        <Link href={`/fornecedor/lotes/${lote.id}`} className="block text-xs text-muted-foreground hover:text-foreground">
          Ver detalhes{lote.status !== "CANDIDATO" ? " e ações" : " e repasse"}
        </Link>
      </CardContent>
    </Card>
  );
}
