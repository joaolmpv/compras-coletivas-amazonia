import Link from "next/link";
import { Leaf } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { logout } from "@/lib/auth/actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NavLinks } from "./nav-links";
import { NotificacoesLote } from "@/components/eventos/notificacoes-lote";
import type { PapelUsuario } from "@/lib/types";

const PAPEL_LABEL: Record<PapelUsuario, string> = {
  COMPRADOR: "Comprador",
  FORNECEDOR: "Fornecedor",
  ADMIN: "Administrador",
};

// F2: links de dashboard por papel -- COMPRADOR e FORNECEDOR nunca veem
// os links um do outro (nem precisam: as rotas sao protegidas por
// exigirSessao, isso aqui e so navegacao).
const LINKS_POR_PAPEL: Record<PapelUsuario, Array<{ href: string; label: string }>> = {
  COMPRADOR: [
    { href: "/intencoes", label: "Minhas intenções" },
    { href: "/lotes", label: "Lotes disponíveis" },
    { href: "/pedidos", label: "Meus pedidos" },
  ],
  FORNECEDOR: [
    { href: "/fornecedor/disponibilidades", label: "Disponibilidades" },
    { href: "/fornecedor/lotes", label: "Meus lotes" },
  ],
  // PARTE 3 (tela admin): unico link do papel ADMIN.
  ADMIN: [{ href: "/admin", label: "Painel admin" }],
};

// Server Component -- le o cookie httpOnly direto (await getSession()),
// nunca precisa de JS no navegador pra saber se esta logado.
export async function Navbar() {
  const session = await getSession();
  const links = session ? LINKS_POR_PAPEL[session.role] : [];

  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <nav className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center gap-1 sm:gap-4">
          <Link href="/" className="mr-2 flex items-center gap-2 font-bold tracking-tight">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Leaf className="size-4" aria-hidden />
            </span>
            <span className="hidden sm:inline">Compras Coletivas Amazônia</span>
          </Link>
          <NavLinks links={links} />
        </div>
        <div className="flex items-center gap-3 text-sm">
          {session ? (
            <>
              <Badge tom="info">{PAPEL_LABEL[session.role]}</Badge>
              <form action={logout}>
                <Button type="submit" variant="ghost" size="sm">
                  Sair
                </Button>
              </form>
            </>
          ) : (
            <>
              <Link href="/login">
                <Button variant="ghost" size="sm">
                  Entrar
                </Button>
              </Link>
              <Link href="/registro">
                <Button size="sm">Cadastrar</Button>
              </Link>
            </>
          )}
        </div>
      </nav>
      {/* E7 (SSE): so comprador/fornecedor tem stream -- admin nao tem
          endpoint (nao foi pedido) e visitante nao tem sessao. */}
      {(session?.role === "COMPRADOR" || session?.role === "FORNECEDOR") && (
        <NotificacoesLote papel={session.role} />
      )}
    </header>
  );
}
