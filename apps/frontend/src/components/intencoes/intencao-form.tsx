"use client";

import { useActionState } from "react";
import { criarIntencao } from "@/lib/intencoes-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";

export function IntencaoForm({
  produtos,
  hubs,
}: {
  produtos: Array<{ value: string; label: string }>;
  hubs: Array<{ value: string; label: string }>;
}) {
  const [state, action, pending] = useActionState(criarIntencao, undefined);

  return (
    <form action={action} className="flex flex-col gap-4">
      <SelectField name="produtoId" label="Produto" placeholder="Selecione o produto" items={produtos} />
      <SelectField name="hubId" label="Hub" placeholder="Selecione o hub" items={hubs} />

      <div className="flex flex-col gap-1.5">
        <label htmlFor="quantidade" className="text-sm font-medium">
          Quantidade
        </label>
        <Input id="quantidade" name="quantidade" type="number" min="1" step="1" required />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="vigenciaFim" className="text-sm font-medium">
          Válida até
        </label>
        <Input id="vigenciaFim" name="vigenciaFim" type="date" required />
      </div>

      {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" disabled={pending} className="mt-2">
        {pending ? "Registrando..." : "Registrar intenção"}
      </Button>
    </form>
  );
}
