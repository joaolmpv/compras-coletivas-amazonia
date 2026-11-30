-- Bug encontrado pelo proprio teste e2e (nao em producao): Prisma SEMPRE
-- faz INSERT ... RETURNING (mesmo sem pedir explicitamente) -- e Postgres
-- exige GRANT SELECT (nao so INSERT) pra avaliar o RETURNING, mesma
-- categoria do achado de "Prisma sempre envia colunas @default
-- explicitamente" (ver design-backend.md 4.4), so que agora sobre
-- RETURNING em vez de colunas de INSERT. app_service so tinha GRANT
-- INSERT em "DocumentoSimulado" (migration 20261130130000) -- faltava
-- SELECT, e sem SELECT nao ha nem politica RLS que cubra o INSERT ...
-- RETURNING.
GRANT SELECT ON "DocumentoSimulado" TO app_service;

CREATE POLICY documentosimulado_select_service ON "DocumentoSimulado"
  FOR SELECT TO app_service USING (true);
