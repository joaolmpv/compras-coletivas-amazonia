import { exigirSessao } from "@/lib/auth/session";
import { listarMeusPedidos } from "@/lib/pedidos";
import { PedidoCard } from "@/components/pedidos/pedido-card";
import { Paginacao } from "@/components/catalogo/paginacao";

export default async function PedidosPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  await exigirSessao(["COMPRADOR"]);

  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);

  const { items: pedidos, pageSize, total } = await listarMeusPedidos(page);

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-bold tracking-tight">Meus pedidos</h1>

      {pedidos.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
          {total === 0 ? "Você ainda não aderiu a nenhum lote." : "Não há pedidos nesta página."}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {pedidos.map((pedido) => (
            <PedidoCard key={pedido.id} pedido={pedido} />
          ))}
        </div>
      )}

      <Paginacao page={page} pageSize={pageSize} total={total} basePath="/pedidos" />
    </main>
  );
}
