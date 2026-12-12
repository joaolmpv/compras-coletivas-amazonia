import type { ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

function BotaoPagina({
  href,
  disabled,
  children,
}: {
  href: string;
  disabled: boolean;
  children: ReactNode;
}) {
  // Quando desabilitado, NAO envolve em <Link> -- um <a> clicavel por
  // cima de um botao "disabled" ainda navegaria.
  if (disabled) {
    return (
      <Button variant="outline" size="sm" disabled>
        {children}
      </Button>
    );
  }
  return (
    <Link href={href}>
      <Button variant="outline" size="sm">
        {children}
      </Button>
    </Link>
  );
}

export function Paginacao({
  page,
  pageSize,
  total,
  basePath = "/",
  query = {},
}: {
  page: number;
  pageSize: number;
  total: number;
  basePath?: string;
  /** Outros filtros a preservar entre paginas (ex: ?status=ABERTO) -- ver
   * app/fornecedor/lotes/page.tsx (F2). Nunca inclui "page" aqui. */
  query?: Record<string, string>;
}) {
  const totalPaginas = Math.max(1, Math.ceil(total / pageSize));
  const temAnterior = page > 1;
  const temProxima = page < totalPaginas;

  function hrefPara(novaPagina: number): string {
    const params = new URLSearchParams(query);
    params.set("page", String(novaPagina));
    return `${basePath}?${params.toString()}`;
  }

  if (total === 0) return null;

  const primeiroItem = (page - 1) * pageSize + 1;
  const ultimoItem = Math.min(page * pageSize, total);

  return (
    <div className="flex flex-col items-center gap-2 border-t pt-4 sm:flex-row sm:justify-between">
      <span className="text-sm text-muted-foreground">
        Mostrando {primeiroItem}–{ultimoItem} de {total}
      </span>
      <div className="flex items-center gap-3">
        <BotaoPagina href={hrefPara(page - 1)} disabled={!temAnterior}>
          ← Anterior
        </BotaoPagina>
        <span className="text-sm font-medium">
          Página {page} de {totalPaginas}
        </span>
        <BotaoPagina href={hrefPara(page + 1)} disabled={!temProxima}>
          Próxima →
        </BotaoPagina>
      </div>
    </div>
  );
}
