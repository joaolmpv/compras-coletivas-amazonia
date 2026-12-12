import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { PedidoLoteComLote } from "@/lib/types";
import { STATUS_LOTE_LABEL, STATUS_LOTE_TOM } from "@/lib/lote-labels";

const formatadorMoeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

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
          Minha parte do frete:{" "}
          <span className="font-semibold text-foreground">
            {pedido.costShare !== null ? formatadorMoeda.format(pedido.costShare) : "ainda não calculada"}
          </span>
        </p>
        <Badge tom={STATUS_LOTE_TOM[pedido.lote.status]}>{STATUS_LOTE_LABEL[pedido.lote.status] ?? pedido.lote.status}</Badge>
        <Link href={`/lotes/${pedido.loteId}`} className="block text-xs text-muted-foreground hover:text-foreground">
          Ver rateio completo
        </Link>
        {podeAvaliar(pedido) && (
          <Link href={`/pedidos/${pedido.id}/avaliar`}>
            <Button size="sm" className="mt-1">
              Avaliar fornecedor
            </Button>
          </Link>
        )}
        {pedido.avaliacao && <p className="text-xs text-muted-foreground">Você já avaliou este pedido.</p>}
      </CardContent>
    </Card>
  );
}
