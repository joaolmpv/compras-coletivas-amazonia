import { notFound } from "next/navigation";
import { ApiError } from "@/lib/api";
import { buscarFornecedor } from "@/lib/catalogo";
import { listarAvaliacoesPublicas } from "@/lib/avaliacoes";
import { PerfilFornecedorCard } from "@/components/fornecedor/perfil-fornecedor-card";
import { AvaliacaoPublicaCard } from "@/components/avaliacoes/avaliacao-publica-card";
import { Paginacao } from "@/components/catalogo/paginacao";

export default async function PerfilFornecedorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { id } = await params;
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);

  let fornecedor;
  try {
    fornecedor = await buscarFornecedor(id);
  } catch (err) {
    if (err instanceof ApiError && err.code === "RECURSO_NAO_ENCONTRADO") {
      notFound();
    }
    throw err;
  }

  const { items: avaliacoes, pageSize, total, mediaRating } = await listarAvaliacoesPublicas(id, page);

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">Perfil do fornecedor</h1>

      <PerfilFornecedorCard fornecedor={fornecedor} mediaRating={mediaRating} totalAvaliacoes={total} />

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-medium">Avaliações</h2>
        {avaliacoes.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {total === 0 ? "Nenhuma avaliação ainda." : "Não há avaliações nesta página."}
          </p>
        ) : (
          <div className="divide-y">
            {avaliacoes.map((avaliacao, i) => (
              <AvaliacaoPublicaCard key={i} avaliacao={avaliacao} />
            ))}
          </div>
        )}
        <Paginacao page={page} pageSize={pageSize} total={total} basePath={`/fornecedores/${id}`} />
      </section>
    </main>
  );
}
