-- Achado real (e2e do F3, LotesService.fechar): Pagamento e Repasse tem
-- FORCE ROW LEVEL SECURITY desde a migration 20261126160000, que so criou
-- politicas de SELECT (pagamento_select_service, repasse_select_service,
-- etc.) -- GRANT INSERT/UPDATE pra app_service existe desde 29/10
-- (migration 20261029191836), mas nunca foi exercitado de verdade at
-- essa migration ate agora (passo 4.6 so fez leitura, "sem fluxo de
-- criacao nesta etapa"). FORCE RLS bloqueia qualquer comando sem politica
-- que o cubra, MESMO com o GRANT de tabela/coluna concedido -- mesma
-- classe de bug ja vista em INSERT...RETURNING exigindo SELECT alem de
-- INSERT. Resultado real sem esta migration: "new row violates row-level
-- security policy for table Pagamento" ao tentar criar o primeiro
-- Pagamento no fechamento do lote.
CREATE POLICY pagamento_insert_service ON "Pagamento"
  FOR INSERT TO app_service WITH CHECK (true);

CREATE POLICY pagamento_update_service ON "Pagamento"
  FOR UPDATE TO app_service USING (true) WITH CHECK (true);

CREATE POLICY repasse_insert_service ON "Repasse"
  FOR INSERT TO app_service WITH CHECK (true);

CREATE POLICY repasse_update_service ON "Repasse"
  FOR UPDATE TO app_service USING (true) WITH CHECK (true);
