"use client";

import { useActionState } from "react";
import { criarDisponibilidade } from "@/lib/disponibilidades-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";

export function DisponibilidadeForm({
  produtos,
  hubs,
}: {
  produtos: Array<{ value: string; label: string }>;
  hubs: Array<{ value: string; label: string }>;
}) {
  const [state, action, pending] = useActionState(criarDisponibilidade, undefined);

  return (
    <form action={action} className="flex flex-col gap-4">
      <SelectField name="produtoId" label="Produto" placeholder="Selecione o produto" items={produtos} />
      <SelectField name="hubId" label="Hub" placeholder="Selecione o hub" items={hubs} />

      <div className="flex flex-col gap-1.5">
        <label htmlFor="quantidadeMinima" className="text-sm font-medium">
          Quantidade mínima para despacho
        </label>
        <Input id="quantidadeMinima" name="quantidadeMinima" type="number" min="1" step="1" required />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="quantidadeMaxima" className="text-sm font-medium">
          Quantidade máxima disponível
        </label>
        <Input id="quantidadeMaxima" name="quantidadeMaxima" type="number" min="1" step="1" required />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="prazoMaximoEsperaDias" className="text-sm font-medium">
          Prazo máximo de espera (dias)
        </label>
        <Input id="prazoMaximoEsperaDias" name="prazoMaximoEsperaDias" type="number" min="1" step="1" required />
      </div>

      {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" disabled={pending} className="mt-2">
        {pending ? "Criando..." : "Criar disponibilidade"}
      </Button>
    </form>
  );
}
