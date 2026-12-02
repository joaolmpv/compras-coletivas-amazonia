"use client";

import { useActionState } from "react";
import { aderir } from "@/lib/lotes-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function AderirForm({ loteId }: { loteId: string }) {
  const [state, action, pending] = useActionState(aderir.bind(null, loteId), undefined);

  return (
    <form action={action} className="flex items-end gap-2">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`quantidade-${loteId}`} className="text-xs font-medium">
          Quantidade
        </label>
        <Input id={`quantidade-${loteId}`} name="quantidade" type="number" min="1" step="1" required className="w-24" />
      </div>
      <Button type="submit" disabled={pending} size="sm">
        {pending ? "Aderindo..." : "Aderir"}
      </Button>
      {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
    </form>
  );
}
