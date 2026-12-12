-- PARTE 4 (B): versiona o GRANT USAGE ON SCHEMA public pros roles de
-- aplicacao -- achado real da PARTE 3 (ver docs/estado-final.md): esse
-- grant NUNCA esteve em nenhuma migration deste repositorio, foi
-- concedido manualmente na configuracao inicial do ambiente local (e,
-- presumivelmente, do Supabase tambem, por fora de qualquer migration).
-- Isso ficou invisivel ate um `prisma migrate diff` recriar o schema
-- "public" do banco local pra comparacao e resetar o grant, quebrando
-- test:rls com "relation ... does not exist" (sintoma real de falta de
-- USAGE no schema, nao de tabela ausente).
--
-- GRANT e idempotente por natureza -- reexecutar esta migration (ou
-- reaplicar o grant manualmente de novo) nao tem efeito colateral.
GRANT USAGE ON SCHEMA public TO
  app_backend,
  app_comprador,
  app_fornecedor,
  app_service,
  app_definer,
  app_auth,
  app_admin;
