"use client";

import { useActionState } from "react";
import { executarCasamento } from "@/lib/admin-casamento-actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

// PARTE 4 (A.1): disparo manual do job de casamento (E5) -- ate aqui so
// existia via @Cron ou chamada direta de API/seed. Mesmo padrao de
// VerificarAuditoriaButton.
export function ExecutarCasamentoButton() {
  const [state, action, pending] = useActionState(executarCasamento, undefined);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Job de casamento (E5)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Cruza intenções de compra ativas com disponibilidades vigentes dos fornecedores e cria lotes{" "}
          <strong>CANDIDATO</strong> quando viável. Roda automaticamente a cada hora — este botão dispara na hora,
          sem esperar.
        </p>
        <form action={action}>
          <Button type="submit" disabled={pending}>
            {pending ? "Executando..." : "Executar agora"}
          </Button>
        </form>

        {state && "error" in state && <p className="text-sm text-destructive">{state.error}</p>}

        {state && "resultado" in state && (
          <div className="rounded-lg border border-muted bg-muted/30 p-3 text-sm">
            <p>Lotes CANDIDATO criados: {state.resultado.lotesCriados.length}</p>
            <p>Descartados por capacidade do hub: {state.resultado.descartadosPorCapacidade}</p>
            {state.resultado.lotesCriados.length === 0 && (
              <p className="text-muted-foreground">
                Nenhum lote criado — sem intenção e disponibilidade suficientes pra formar um lote agora.
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
