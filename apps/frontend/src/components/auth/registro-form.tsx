"use client";

import { useActionState } from "react";
import { registrar } from "@/lib/auth/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function RegistroForm() {
  const [state, action, pending] = useActionState(registrar, undefined);

  return (
    <form action={action} className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-1.5">
        <legend className="text-sm font-medium">Eu sou</legend>
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-1.5">
            <input type="radio" name="papel" value="COMPRADOR" defaultChecked />
            Comprador
          </label>
          <label className="flex items-center gap-1.5">
            <input type="radio" name="papel" value="FORNECEDOR" />
            Fornecedor
          </label>
        </div>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="name" className="text-sm font-medium">
          Nome
        </label>
        <Input id="name" name="name" required autoComplete="name" />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="document" className="text-sm font-medium">
          CNPJ
        </label>
        <Input id="document" name="document" required />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="email" className="text-sm font-medium">
          E-mail
        </label>
        <Input id="email" name="email" type="email" required autoComplete="email" />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="senha" className="text-sm font-medium">
          Senha
        </label>
        <Input
          id="senha"
          name="senha"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
        />
      </div>

      {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" disabled={pending} className="mt-2">
        {pending ? "Criando conta..." : "Criar conta"}
      </Button>
    </form>
  );
}
