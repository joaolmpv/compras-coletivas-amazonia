-- D1 (deploy no Supabase, 09/12/2026): achado real pelo test:rls --
-- "Usuario", "SessaoRefreshToken" e "LogAuditoria" apareceram com RLS
-- HABILITADA no Supabase (rls_habilitada=t em pg_class), SEM NENHUMA
-- politica (0 linhas em pg_policy pra elas). Nenhuma migration deste
-- repositorio jamais fez `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`
-- nessas 3 tabelas -- confirmado por grep em todas as migrations antes
-- de escrever esta. Suspeita: comportamento/acao automatica do proprio
-- Supabase (dashboard ou provisionamento do projeto), fora do controle
-- deste repositorio.
--
-- Efeito real, reproduzido: RLS habilitada + zero politicas bloqueia
-- TUDO pra quem nao e owner -- "app_auth" (que so acessa via GRANT, de
-- proposito, porque roda ANTES de qualquer identidade de sessao existir
-- -- login/cadastro) ficou vendo 0 linhas em "Usuario", quebrando login
-- de verdade.
--
-- O design original destas 3 tabelas (ver comentarios nas migrations
-- 20261028174627 e 20261029191915) sempre foi "sem RLS, so GRANT + (pra
-- LogAuditoria) trigger de imutabilidade" -- nunca tiveram ENABLE nem
-- FORCE em nenhum momento da historia do projeto. Esta migration so
-- RESTAURA esse desenho explicitamente, idempotente (sem erro se RLS ja
-- estiver desabilitada, como e o caso no ambiente local).
ALTER TABLE "Usuario" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "SessaoRefreshToken" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "LogAuditoria" DISABLE ROW LEVEL SECURITY;
