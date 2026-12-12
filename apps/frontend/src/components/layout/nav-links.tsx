"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "cn";

// Extraido do Navbar (Server Component) pra poder usar usePathname() --
// so esta parte precisa ser client, o resto (sessao via cookie httpOnly)
// continua so no servidor.
//
// Reformulacao visual: a rota ativa agora ganha um FUNDO (pill), nao so
// peso de fonte -- "nao muita facilidade visivel de onde ir" era um
// feedback real, e um texto so um pouco mais escuro se perde fácil numa
// barra de navegacao sem cor nenhuma.
export function NavLinks({ links }: { links: Array<{ href: string; label: string }> }) {
  const pathname = usePathname();

  return (
    <>
      {links.map((link) => {
        const ativo = pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={ativo ? "page" : undefined}
            className={cn(
              "rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
              ativo ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {link.label}
          </Link>
        );
      })}
    </>
  );
}
