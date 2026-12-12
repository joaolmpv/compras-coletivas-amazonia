import { exigirSessao } from "@/lib/auth/session";
import { listarDisponibilidades } from "@/lib/disponibilidades";
import { listarProdutos } from "@/lib/catalogo";
import { listarHubs } from "@/lib/hubs";
import { DisponibilidadeForm } from "@/components/fornecedor/disponibilidade-form";
import { DisponibilidadeRow } from "@/components/fornecedor/disponibilidade-row";
import { Paginacao } from "@/components/catalogo/paginacao";

export default async function DisponibilidadesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const session = await exigirSessao(["FORNECEDOR"]);

  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);

  const [{ items: disponibilidades, pageSize, total }, { items: produtos }, { items: hubs }] = await Promise.all([
    listarDisponibilidades(page),
    listarProdutos(1, 100, session.perfilId ?? undefined),
    listarHubs(),
  ]);

  const nomeProdutoPorId = new Map(produtos.map((p) => [p.id, p.name]));
  const nomeHubPorId = new Map(hubs.map((h) => [h.id, h.name]));

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Minhas disponibilidades</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Declare, por produto e hub, quanto você consegue despachar e em que prazo. O sistema casa isso
          automaticamente com as intenções de compra dos clientes.
        </p>
      </div>

      {produtos.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">
          Cadastre ao menos um produto antes de declarar disponibilidade.
        </p>
      ) : (
        <section className="max-w-md">
          <h2 className="mb-3 text-lg font-semibold">Nova disponibilidade</h2>
          <DisponibilidadeForm
            produtos={produtos.map((p) => ({ value: p.id, label: p.name }))}
            hubs={hubs.map((h) => ({ value: h.id, label: `${h.name} (${h.city})` }))}
          />
        </section>
      )}

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">Disponibilidades declaradas</h2>
        {disponibilidades.length === 0 ? (
          <p className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
            Nenhuma disponibilidade declarada ainda.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {disponibilidades.map((disponibilidade) => (
              <DisponibilidadeRow
                key={disponibilidade.id}
                disponibilidade={disponibilidade}
                nomeProduto={nomeProdutoPorId.get(disponibilidade.produtoId) ?? disponibilidade.produtoId}
                nomeHub={nomeHubPorId.get(disponibilidade.hubId) ?? disponibilidade.hubId}
              />
            ))}
          </div>
        )}
        <Paginacao page={page} pageSize={pageSize} total={total} basePath="/fornecedor/disponibilidades" />
      </section>
    </main>
  );
}
