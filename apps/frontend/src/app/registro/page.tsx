import { redirect } from "next/navigation";
import Link from "next/link";
import { Sprout } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { RegistroForm } from "@/components/auth/registro-form";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export default async function RegistroPage() {
  const session = await getSession();
  if (session) {
    redirect("/");
  }

  return (
    <main className="flex w-full flex-1 flex-col items-center justify-center bg-gradient-to-br from-primary/10 via-background to-background px-4 py-16">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Sprout className="size-6" aria-hidden />
          </span>
          <h1 className="text-2xl font-bold tracking-tight">Criar conta</h1>
          <p className="text-sm text-muted-foreground">Cadastre-se como comprador ou fornecedor.</p>
        </div>
        <Card>
          <CardHeader className="sr-only">Formulário de cadastro</CardHeader>
          <CardContent>
            <RegistroForm />
          </CardContent>
        </Card>
        <p className="text-center text-sm text-muted-foreground">
          Já tem uma conta?{" "}
          <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
            Entrar
          </Link>
        </p>
      </div>
    </main>
  );
}
