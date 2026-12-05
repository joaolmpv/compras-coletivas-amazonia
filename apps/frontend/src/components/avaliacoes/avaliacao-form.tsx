"use client";

import { useActionState } from "react";
import { criarAvaliacao } from "@/lib/avaliacoes-actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { EstrelasInput } from "./estrelas-input";

export function AvaliacaoForm({ pedidoLoteId }: { pedidoLoteId: string }) {
  const [state, action, pending] = useActionState(criarAvaliacao.bind(null, pedidoLoteId), undefined);

  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Nota</span>
        <EstrelasInput />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="comment" className="text-sm font-medium">
          Comentário (opcional)
        </label>
        <Textarea id="comment" name="comment" rows={4} maxLength={2000} />
      </div>

      {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" disabled={pending} className="mt-2">
        {pending ? "Enviando..." : "Enviar avaliação"}
      </Button>
    </form>
  );
}
