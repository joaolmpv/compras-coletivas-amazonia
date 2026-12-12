// Fallback de Suspense pra toda a arvore de rotas (PARTE 3, A.2) -- um
// loading.tsx na raiz envolve {children} do layout raiz, que e o
// restante do app inteiro; uma rota especifica pode sobrescrever com o
// proprio loading.tsx mais perto da folha se precisar de algo mais
// detalhado (nenhuma precisou ainda).
export default function Loading() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-4 py-16">
      <div className="flex flex-col items-center gap-3 text-muted-foreground">
        <div
          className="h-8 w-8 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-foreground"
          role="status"
          aria-label="Carregando"
        />
        <p className="text-sm">Carregando...</p>
      </div>
    </main>
  );
}
