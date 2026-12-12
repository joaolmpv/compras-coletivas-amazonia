import { listarProdutos } from "@/lib/catalogo";
import { ProdutoCard } from "@/components/catalogo/produto-card";
import { Paginacao } from "@/components/catalogo/paginacao";

export default async function CatalogoPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);

  const { items: produtos, pageSize, total } = await listarProdutos(page);

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-bold tracking-tight">Catálogo de produtos</h1>

      {produtos.length === 0 ? (
        <p className="text-muted-foreground">
          {total === 0
            ? "Nenhum produto cadastrado ainda."
            : "Não há produtos nesta página."}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {produtos.map((produto) => (
            <ProdutoCard key={produto.id} produto={produto} />
          ))}
        </div>
      )}

      <Paginacao page={page} pageSize={pageSize} total={total} />
    </main>
  );
}
