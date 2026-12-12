import { exigirSessao } from "@/lib/auth/session";
import { listarIntencoes } from "@/lib/intencoes";
import { listarProdutos } from "@/lib/catalogo";
import { listarHubs } from "@/lib/hubs";
import { IntencaoForm } from "@/components/intencoes/intencao-form";
import { IntencaoCard } from "@/components/intencoes/intencao-card";
import { Paginacao } from "@/components/catalogo/paginacao";

export default async function IntencoesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  await exigirSessao(["COMPRADOR"]);

  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);

  const [{ items: intencoes, pageSize, total }, { items: produtos }, { items: hubs }] = await Promise.all([
    listarIntencoes(page),
    listarProdutos(1, 100),
    listarHubs(),
  ]);

  const nomeProdutoPorId = new Map(produtos.map((p) => [p.id, p.name]));
  const nomeHubPorId = new Map(hubs.map((h) => [h.id, h.name]));

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Minhas intenções de compra</h1>
        <p className="text-sm text-muted-foreground">
          Registre quanto você quer comprar de um produto, num hub, até uma data -- o sistema casa isso
          automaticamente com a disponibilidade dos fornecedores.
        </p>
      </div>

      <section className="max-w-md">
        <h2 className="mb-3 text-lg font-medium">Nova intenção</h2>
        <IntencaoForm
          produtos={produtos.map((p) => ({ value: p.id, label: p.name }))}
          hubs={hubs.map((h) => ({ value: h.id, label: `${h.name} (${h.city})` }))}
        />
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-medium">Intenções registradas</h2>
        {intencoes.length === 0 ? (
          <p className="text-muted-foreground">Nenhuma intenção registrada ainda.</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {intencoes.map((intencao) => (
              <IntencaoCard
                key={intencao.id}
                intencao={intencao}
                nomeProduto={nomeProdutoPorId.get(intencao.produtoId) ?? intencao.produtoId}
                nomeHub={nomeHubPorId.get(intencao.hubId) ?? intencao.hubId}
              />
            ))}
          </div>
        )}
        <Paginacao page={page} pageSize={pageSize} total={total} basePath="/intencoes" />
      </section>
    </main>
  );
}
