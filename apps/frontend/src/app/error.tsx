"use client"; // error.tsx e sempre Client Component (exigencia do Next)

import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

// Fronteira de erro pra toda a arvore de rotas (PARTE 3, A.2) -- mesmo
// raciocinio de loading.tsx: um error.tsx na raiz cobre {children} do
// layout raiz inteiro. Antes disso, qualquer erro nao tratado caia na
// tela generica do Next, nunca numa tela do proprio produto.
export default function ErroGlobal({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Erro nao tratado numa pagina:", error);
  }, [error]);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <h1 className="text-xl font-semibold">Algo deu errado</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        Não foi possível carregar esta página. Isso pode ser temporário — tente novamente, ou volte para o início.
      </p>
      <div className="flex gap-2">
        <Button onClick={reset}>Tentar de novo</Button>
        <Link href="/">
          <Button variant="outline">Voltar ao início</Button>
        </Link>
      </div>
    </main>
  );
}
