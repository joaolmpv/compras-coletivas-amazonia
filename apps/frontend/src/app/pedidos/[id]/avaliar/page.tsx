import { notFound } from "next/navigation";
import Link from "next/link";
import { exigirSessao } from "@/lib/auth/session";
import { listarMeusPedidos } from "@/lib/pedidos";
import { AvaliacaoForm } from "@/components/avaliacoes/avaliacao-form";

// Sem GET /pedidos/:id dedicado (F2 so trouxe a listagem) -- busca na
// propria listagem (pageSize alto, escala pequena de demo) e localiza
// pelo id na URL. RLS (pedidolote_own) ja garante que a lista so tem
// pedidos do proprio comprador -- um id de outro comprador simplesmente
// nao aparece aqui, e cai no notFound() abaixo, mesmo efeito de 404.
export default async function AvaliarPedidoPage({ params }: { params: Promise<{ id: string }> }) {
  await exigirSessao(["COMPRADOR"]);
  const { id } = await params;

  const { items: pedidos } = await listarMeusPedidos(1, 100);
  const pedido = pedidos.find((p) => p.id === id);
  if (!pedido) {
    notFound();
  }

  const elegivel =
    !pedido.avaliacao &&
    (pedido.lote.status === "ENTREGUE" ||
      (pedido.lote.status === "CANCELADO" && pedido.lote.motivoCancelamento === "FORNECEDOR_NAO_DESPACHOU"));

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-4 py-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Avaliar pedido</h1>
        <p className="text-sm text-muted-foreground">
          {pedido.lote.produto.name} -- {pedido.lote.hub.name}
        </p>
      </div>

      {pedido.avaliacao ? (
        <p className="text-sm text-muted-foreground">Você já avaliou este pedido.</p>
      ) : !elegivel ? (
        <p className="text-sm text-muted-foreground">
          Avaliação só é permitida depois que o lote for entregue, ou cancelado por falta de despacho do fornecedor.
        </p>
      ) : (
        <AvaliacaoForm pedidoLoteId={pedido.id} />
      )}

      <Link href="/pedidos" className="text-sm text-muted-foreground hover:text-foreground">
        Voltar para meus pedidos
      </Link>
    </main>
  );
}
