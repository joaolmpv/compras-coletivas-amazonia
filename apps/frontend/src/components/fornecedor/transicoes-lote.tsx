"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import {
  confirmarLote,
  despacharLote,
  entregarLote,
  fecharLote,
  marcarNaoDespachadoLote,
  recusarLote,
  type TransicaoLoteState,
} from "@/lib/fornecedor-lotes-actions";
import type { StatusLote } from "@/lib/types";

type Acao = (loteId: string, state: TransicaoLoteState, formData: FormData) => Promise<TransicaoLoteState>;

// PARTE 4 (A): um botao por transicao disponivel pro status atual do
// lote -- a maquina de estados inteira (CANDIDATO->ABERTO/CANCELADO,
// ABERTO->FECHADO, FECHADO->DESPACHADO/CANCELADO, DESPACHADO->ENTREGUE)
// so existia via API/seed antes disto (ver docs/estado-final.md e
// docs/roteiro-demo.md). Cada botao mostra erro (inclusive 429, ja
// mapeado em lib/erros.ts) embaixo de si mesmo; sucesso redireciona pra
// esta mesma pagina (fornecedor-lotes-actions.ts), que busca o lote de
// novo no servidor -- "mostrar o estado resultante" e so o proprio
// <h1>/badge de status da pagina de detalhe refletindo o status novo,
// sem duplicar logica de exibicao aqui. O SSE (EventosLoteService) ja
// dispara server-side em toda transicao, independente do frontend --
// quem estiver com a pagina de /lotes ou /fornecedor/lotes aberta recebe
// o toast normalmente.
function BotaoTransicao({
  loteId,
  acao,
  label,
  labelPendente,
  variant,
}: {
  loteId: string;
  acao: Acao;
  label: string;
  labelPendente: string;
  variant?: "default" | "destructive" | "outline";
}) {
  const [estado, acaoLigada, pendente] = useActionState(acao.bind(null, loteId), undefined);

  return (
    <div className="flex flex-col gap-1">
      <form action={acaoLigada}>
        <Button type="submit" size="sm" variant={variant} disabled={pendente}>
          {pendente ? labelPendente : label}
        </Button>
      </form>
      {estado?.error && <p className="text-xs text-destructive">{estado.error}</p>}
    </div>
  );
}

export function TransicoesLote({ loteId, status }: { loteId: string; status: StatusLote }) {
  if (status === "CANDIDATO") {
    return (
      <div className="flex gap-2">
        <BotaoTransicao loteId={loteId} acao={confirmarLote} label="Confirmar" labelPendente="Confirmando..." />
        <BotaoTransicao
          loteId={loteId}
          acao={recusarLote}
          label="Recusar"
          labelPendente="Recusando..."
          variant="destructive"
        />
      </div>
    );
  }

  if (status === "ABERTO") {
    return <BotaoTransicao loteId={loteId} acao={fecharLote} label="Fechar lote" labelPendente="Fechando..." />;
  }

  if (status === "FECHADO") {
    return (
      <div className="flex gap-2">
        <BotaoTransicao loteId={loteId} acao={despacharLote} label="Despachar" labelPendente="Despachando..." />
        <BotaoTransicao
          loteId={loteId}
          acao={marcarNaoDespachadoLote}
          label="Marcar não despachado"
          labelPendente="Marcando..."
          variant="destructive"
        />
      </div>
    );
  }

  if (status === "DESPACHADO") {
    return (
      <BotaoTransicao loteId={loteId} acao={entregarLote} label="Confirmar entrega" labelPendente="Confirmando..." />
    );
  }

  // ENTREGUE/CANCELADO -- estado terminal, nenhuma acao.
  return null;
}
