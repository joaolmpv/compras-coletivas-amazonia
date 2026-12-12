import Link from "next/link";
import { cn } from "cn";
import { exigirSessao } from "@/lib/auth/session";
import { listarLotesFornecedor } from "@/lib/fornecedor-lotes";
import { listarProdutos } from "@/lib/catalogo";
import { listarHubs } from "@/lib/hubs";
import { LoteFornecedorCard } from "@/components/fornecedor/lote-fornecedor-card";
import { Paginacao } from "@/components/catalogo/paginacao";
import { STATUS_LOTE_LABEL } from "@/lib/lote-labels";
import type { StatusLote } from "@/lib/types";

const STATUS_VALIDOS: StatusLote[] = ["CANDIDATO", "ABERTO", "FECHADO", "DESPACHADO", "ENTREGUE", "CANCELADO"];

export default async function LotesFornecedorPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; status?: string }>;
}) {
  const session = await exigirSessao(["FORNECEDOR"]);

  const { page: pageParam, status: statusParam } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);
  const status = STATUS_VALIDOS.includes(statusParam as StatusLote) ? (statusParam as StatusLote) : undefined;

  const [{ items: lotes, pageSize, total }, { items: produtos }, { items: hubs }] = await Promise.all([
    listarLotesFornecedor(status, page),
    listarProdutos(1, 100, session.perfilId ?? undefined),
    listarHubs(),
  ]);

  const nomeProdutoPorId = new Map(produtos.map((p) => [p.id, p.name]));
  const nomeHubPorId = new Map(hubs.map((h) => [h.id, h.name]));

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-bold tracking-tight">Meus lotes</h1>

      <div className="flex flex-wrap gap-2 text-sm" role="group" aria-label="Filtrar por status">
        <Link
          href="/fornecedor/lotes"
          className={cn(
            "rounded-full px-3 py-1.5 font-medium transition-colors",
            !status ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground",
          )}
        >
          Todos
        </Link>
        {STATUS_VALIDOS.map((s) => (
          <Link
            key={s}
            href={`/fornecedor/lotes?status=${s}`}
            className={cn(
              "rounded-full px-3 py-1.5 font-medium transition-colors",
              status === s ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground",
            )}
          >
            {STATUS_LOTE_LABEL[s]?.split(" (")[0] ?? s}
          </Link>
        ))}
      </div>

      {lotes.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
          {total === 0 ? "Nenhum lote encontrado." : "Não há lotes nesta página."}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {lotes.map((lote) => (
            <LoteFornecedorCard
              key={lote.id}
              lote={lote}
              nomeProduto={nomeProdutoPorId.get(lote.produtoId) ?? lote.produtoId}
              nomeHub={nomeHubPorId.get(lote.hubId) ?? lote.hubId}
            />
          ))}
        </div>
      )}

      <Paginacao
        page={page}
        pageSize={pageSize}
        total={total}
        basePath="/fornecedor/lotes"
        query={status ? { status } : {}}
      />
    </main>
  );
}
