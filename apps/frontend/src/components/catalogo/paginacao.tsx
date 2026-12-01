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
}: {
  page: number;
  pageSize: number;
  total: number;
  basePath?: string;
}) {
  const totalPaginas = Math.max(1, Math.ceil(total / pageSize));
  const temAnterior = page > 1;
  const temProxima = page < totalPaginas;

  return (
    <div className="flex items-center justify-center gap-3">
      <BotaoPagina href={`${basePath}?page=${page - 1}`} disabled={!temAnterior}>
        Anterior
      </BotaoPagina>
      <span className="text-sm text-muted-foreground">
        Página {page} de {totalPaginas}
      </span>
      <BotaoPagina href={`${basePath}?page=${page + 1}`} disabled={!temProxima}>
        Próxima
      </BotaoPagina>
    </div>
  );
}
