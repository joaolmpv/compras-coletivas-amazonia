"use client";

import { useActionState } from "react";
import { verificarAuditoria } from "@/lib/admin-actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

// E6/PARTE 3 -- botao que chama GET /admin/auditoria/verificar e mostra
// totalLinhas/integra/primeiraQuebraId. useActionState com um <form> sem
// nenhum campo (so o botao) -- mesmo padrao de AderirForm, so que sem
// input nenhum pra coletar.
export function VerificarAuditoriaButton() {
  const [state, action, pending] = useActionState(verificarAuditoria, undefined);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Integridade da auditoria (E6)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Recalcula a cadeia de hash inteira de <code>LogAuditoria</code> e compara com o que está gravado.
        </p>
        <form action={action}>
          <Button type="submit" disabled={pending}>
            {pending ? "Verificando..." : "Verificar integridade"}
          </Button>
        </form>

        {state && "error" in state && <p className="text-sm text-destructive">{state.error}</p>}

        {state && "resultado" in state && (
          <div
            className={
              state.resultado.integra
                ? "rounded-lg border border-green-600/30 bg-green-600/10 p-3 text-sm"
                : "rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm"
            }
          >
            <p className="font-medium">{state.resultado.integra ? "Cadeia íntegra" : "Cadeia com quebra"}</p>
            <p>Total de linhas: {state.resultado.totalLinhas}</p>
            {!state.resultado.integra && (
              <>
                <p>Primeira quebra: {state.resultado.primeiraQuebraId}</p>
                <p>Detalhe: {state.resultado.detalhe}</p>
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
