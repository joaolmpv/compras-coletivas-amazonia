import { exigirSessao } from "@/lib/auth/session";
import { listarLotesAbertos } from "@/lib/lotes";
import { LoteDisponivelCard } from "@/components/lotes/lote-disponivel-card";
import { Paginacao } from "@/components/catalogo/paginacao";

export default async function LotesDisponiveisPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  await exigirSessao(["COMPRADOR"]);

  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);

  const { items: lotes, pageSize, total } = await listarLotesAbertos(page);

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Lotes disponíveis para adesão</h1>
        <p className="text-sm text-muted-foreground">
          Lotes abertos formados pelo casamento entre intenções de compra e disponibilidade dos
          fornecedores. Adira pra entrar no rateio do frete.
        </p>
      </div>

      {lotes.length === 0 ? (
        <p className="text-muted-foreground">
          {total === 0 ? "Nenhum lote aberto no momento." : "Não há lotes nesta página."}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {lotes.map((lote) => (
            <LoteDisponivelCard key={lote.id} lote={lote} />
          ))}
        </div>
      )}

      <Paginacao page={page} pageSize={pageSize} total={total} basePath="/lotes" />
    </main>
  );
}
