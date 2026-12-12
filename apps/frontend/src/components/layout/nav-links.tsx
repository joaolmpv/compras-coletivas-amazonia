"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Extraido do Navbar (Server Component) pra poder usar usePathname() --
// so esta parte precisa ser client, o resto (sessao via cookie httpOnly)
// continua so no servidor.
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
            className={
              ativo
                ? "text-sm font-medium text-foreground"
                : "text-sm text-muted-foreground hover:text-foreground"
            }
          >
            {link.label}
          </Link>
        );
      })}
    </>
  );
}
