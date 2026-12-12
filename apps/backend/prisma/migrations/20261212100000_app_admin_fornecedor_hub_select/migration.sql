-- Tela admin (frontend, PARTE 3): lista de lotes precisa mostrar nome do
-- fornecedor e do hub -- app_admin nunca tinha SELECT em "Fornecedor" nem
-- em "HubLogistico" (GRANT por etapa que de fato usa, nao preemptivo,
-- mesmo padrao desde a E1).
--
-- "Fornecedor" ja tem uma policy publica (fornecedor_select_publico, FOR
-- SELECT USING (true), sem "TO <role>" -- vale pra qualquer role) --
-- so falta o GRANT.
GRANT SELECT ON "Fornecedor" TO app_admin;

-- "HubLogistico" tem uma policy restrita a TO app_comprador,
-- app_fornecedor, app_service (migration 20261123180000) -- app_admin
-- nao estava na lista. Nao dá pra editar a migration ja aplicada (regra
-- #3) -- recria a mesma policy com app_admin incluido.
DROP POLICY hub_select_catalogo ON "HubLogistico";
CREATE POLICY hub_select_catalogo ON "HubLogistico"
  FOR SELECT TO app_comprador, app_fornecedor, app_service, app_admin
  USING (true);
GRANT SELECT ON "HubLogistico" TO app_admin;
