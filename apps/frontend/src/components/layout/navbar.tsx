import Link from "next/link";
import { getSession } from "@/lib/auth/session";
import { logout } from "@/lib/auth/actions";
import { Button } from "@/components/ui/button";
import type { PapelUsuario } from "@/lib/types";

const PAPEL_LABEL: Record<PapelUsuario, string> = {
  COMPRADOR: "Comprador",
  FORNECEDOR: "Fornecedor",
  ADMIN: "Administrador",
};

// Server Component -- le o cookie httpOnly direto (await getSession()),
// nunca precisa de JS no navegador pra saber se esta logado.
export async function Navbar() {
  const session = await getSession();

  return (
    <header className="border-b bg-background">
      <nav className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
        <Link href="/" className="font-semibold">
          Compras Coletivas Amazônia
        </Link>
        <div className="flex items-center gap-3 text-sm">
          {session ? (
            <>
              <span className="text-muted-foreground">{PAPEL_LABEL[session.role]}</span>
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
    </header>
  );
}
