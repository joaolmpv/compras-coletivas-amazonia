import { exigirSessao } from "@/lib/auth/session";
import { listarLotesAdmin } from "@/lib/admin";
import { listarFornecedores } from "@/lib/catalogo";
import { VerificarAuditoriaButton } from "@/components/admin/verificar-auditoria-button";
import { ExecutarCasamentoButton } from "@/components/admin/executar-casamento-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { STATUS_LOTE_LABEL } from "@/lib/lote-labels";

const formatadorMoeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

// Papel ADMIN, so (RlsInterceptor/RolesGuard do backend repetem a
// checagem de verdade -- isto aqui so decide o que RENDERIZAR). Sem
// paginacao nesta primeira versao -- so as 20 linhas mais recentes de
// cada lista, pensado como visao geral/demo, nao um CRUD administrativo
// completo.
export default async function AdminPage() {
  await exigirSessao(["ADMIN"]);

  const [lotes, fornecedores] = await Promise.all([
    listarLotesAdmin(1, 20),
    listarFornecedores(1, 20),
  ]);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-8">
      <div>
        <h1 className="text-2xl font-semibold">Painel admin</h1>
        <p className="text-sm text-muted-foreground">
          Visão geral de todos os lotes e fornecedores — sem anonimização (papel admin vê tudo).
        </p>
      </div>

      <ExecutarCasamentoButton />
      <VerificarAuditoriaButton />

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Lotes ({lotes.total})</h2>
        {lotes.items.length === 0 ? (
          <p className="text-muted-foreground">Nenhum lote ainda.</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {lotes.items.map((lote) => (
              <Card key={lote.id}>
                <CardHeader>
                  <CardTitle className="text-base">{lote.produto.name}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-1 text-sm">
                  <p>{STATUS_LOTE_LABEL[lote.status] ?? lote.status}</p>
                  <p className="text-muted-foreground">
                    {lote.hub.name} ({lote.hub.city})
                  </p>
                  <p>
                    Fornecedor: {lote.fornecedor?.name ?? "—"}
                    {lote.fornecedor?.reputationScore != null && (
                      <span className="text-muted-foreground"> · reputação {lote.fornecedor.reputationScore.toFixed(2)}</span>
                    )}
                  </p>
                  <p>Custo total: {lote.totalCost !== null ? formatadorMoeda.format(lote.totalCost) : "ainda não definido"}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Fornecedores ({fornecedores.total})</h2>
        {fornecedores.items.length === 0 ? (
          <p className="text-muted-foreground">Nenhum fornecedor ainda.</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {fornecedores.items.map((fornecedor) => (
              <Card key={fornecedor.id}>
                <CardHeader>
                  <CardTitle className="text-base">{fornecedor.name}</CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground">
                  {fornecedor.reputationScore != null
                    ? `Reputação: ${fornecedor.reputationScore.toFixed(2)}`
                    : "Reputação ainda não calculada"}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
