"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { EventoLote } from "@/lib/types";
import { STATUS_LOTE_LABEL } from "@/lib/lote-labels";

type Papel = "COMPRADOR" | "FORNECEDOR";

type Notificacao = EventoLote & { id: string };

const DURACAO_VISIVEL_MS = 10_000;
// Falhas seguidas antes de assumir que a sessao expirou e parar de tentar
// reconectar sozinho -- EventSource reconecta automatico, mas sem isso um
// token expirado (sem refresh automatico no frontend, limitacao conhecida)
// ficaria tentando pra sempre em silencio.
const FALHAS_PARA_AVISAR_SESSAO_EXPIRADA = 3;

function caminhoDoLote(papel: Papel, loteId: string): string {
  return papel === "COMPRADOR" ? `/lotes/${loteId}` : `/fornecedor/lotes/${loteId}`;
}

/** E7 (SSE) -- conecta em /api/eventos/lotes/{comprador,fornecedor} (proxy
 * same-origin, ver lib/eventos-proxy.ts) e mostra um toast por evento
 * recebido. EventSource reconecta automaticamente sozinho (comportamento
 * nativo do navegador) -- o indicador de status aqui e so feedback visual,
 * nao uma reimplementacao da reconexao. */
export function NotificacoesLote({ papel }: { papel: Papel }) {
  const [notificacoes, setNotificacoes] = useState<Notificacao[]>([]);
  const [sessaoPossivelmenteExpirada, setSessaoPossivelmenteExpirada] = useState(false);
  const falhasSeguidas = useRef(0);

  useEffect(() => {
    const caminho = papel === "COMPRADOR" ? "comprador" : "fornecedor";
    const eventSource = new EventSource(`/api/eventos/lotes/${caminho}`);

    eventSource.addEventListener("open", () => {
      falhasSeguidas.current = 0;
      setSessaoPossivelmenteExpirada(false);
    });

    eventSource.addEventListener("error", () => {
      falhasSeguidas.current += 1;
      if (falhasSeguidas.current >= FALHAS_PARA_AVISAR_SESSAO_EXPIRADA) {
        setSessaoPossivelmenteExpirada(true);
      }
    });

    eventSource.addEventListener("lote-status", (evento) => {
      try {
        const dados = JSON.parse((evento as MessageEvent<string>).data) as EventoLote;
        const id = `${dados.loteId}-${dados.timestamp}`;
        setNotificacoes((atual) => [...atual, { ...dados, id }]);
        setTimeout(() => {
          setNotificacoes((atual) => atual.filter((n) => n.id !== id));
        }, DURACAO_VISIVEL_MS);
      } catch {
        // Evento mal formado -- ignora silenciosamente, nunca quebra a UI
        // por causa de uma notificacao (nao e dado critico).
      }
    });

    return () => eventSource.close();
  }, [papel]);

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2">
      {sessaoPossivelmenteExpirada && (
        <div className="pointer-events-auto rounded-lg border bg-background p-3 text-sm shadow-lg">
          <p className="font-medium">Conexão de notificações perdida</p>
          <p className="text-muted-foreground">Sua sessão pode ter expirado — atualize a página para reconectar.</p>
        </div>
      )}
      {notificacoes.map((n) => (
        <Link
          key={n.id}
          href={caminhoDoLote(papel, n.loteId)}
          className="pointer-events-auto block rounded-lg border bg-background p-3 text-sm shadow-lg transition hover:bg-muted/50"
        >
          <p className="font-medium">Lote atualizado</p>
          <p className="text-muted-foreground">{STATUS_LOTE_LABEL[n.status] ?? n.status}</p>
        </Link>
      ))}
    </div>
  );
}
