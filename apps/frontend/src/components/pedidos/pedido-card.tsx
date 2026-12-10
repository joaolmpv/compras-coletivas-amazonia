import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { PedidoLoteComLote } from "@/lib/types";

const formatadorMoeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

const STATUS_LOTE_LABEL: Record<string, string> = {
  CANDIDATO: "Candidato",
  ABERTO: "Aberto",
  FECHADO: "Fechado",
  DESPACHADO: "Despachado",
  ENTREGUE: "Entregue",
  CANCELADO: "Cancelado",
};

// F3: avaliacao so e permitida com lote ENTREGUE, ou CANCELADO
// especificamente por FORNECEDOR_NAO_DESPACHOU (fn_avaliacao_requer_entregue,
// backend) -- mesma regra espelhada aqui so pra decidir se mostra o link,
// a validacao de verdade continua sendo o trigger.
function podeAvaliar(pedido: PedidoLoteComLote): boolean {
  if (pedido.avaliacao) return false;
  if (pedido.lote.status === 'ENTREGUE') return true;
  return pedido.lote.status === 'CANCELADO' && pedido.lote.motivoCancelamento === 'FORNECEDOR_NAO_DESPACHOU';
}

export function PedidoCard({ pedido }: { pedido: PedidoLoteComLote }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{pedido.lote.produto.name}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        <p className="text-sm text-muted-foreground">
          {pedido.lote.hub.name} ({pedido.lote.hub.city})
        </p>
        <p className="text-sm">
          Quantidade: {pedido.quantidade} {pedido.lote.produto.unidadeComercial}
        </p>
        <p className="text-sm">
          Minha parte do frete: {pedido.costShare !== null ? formatadorMoeda.format(pedido.costShare) : "ainda não calculada"}
        </p>
        <p className="text-xs text-muted-foreground">{STATUS_LOTE_LABEL[pedido.lote.status] ?? pedido.lote.status}</p>
        <Link href={`/lotes/${pedido.loteId}`} className="text-xs text-muted-foreground hover:text-foreground">
          Ver rateio completo
        </Link>
        {podeAvaliar(pedido) && (
          <Link href={`/pedidos/${pedido.id}/avaliar`} className="block text-xs font-medium text-primary hover:underline">
            Avaliar
          </Link>
        )}
        {pedido.avaliacao && <p className="text-xs text-muted-foreground">Você já avaliou este pedido.</p>}
      </CardContent>
    </Card>
  );
}
