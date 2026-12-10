-- OE4 (reputacao): Fornecedor.reputationScore e Avaliacao.sentimentScore ja
-- existem no schema desde a E1 (colunas nullable, nunca escritas) -- sem
-- migration de schema nova aqui, so GRANT/politica, que faltavam desde
-- sempre (lacuna documentada explicitamente na migration 20261112140512:
-- "app_service hoje NAO tem GRANT algum em Avaliacao -- nem SELECT, nem
-- UPDATE em sentimentScore... ficam para E4/OE4, cada um com seu proprio
-- GRANT+teste quando o codigo que os usa existir").
--
-- As duas tabelas tem FORCE ROW LEVEL SECURITY (Fornecedor desde
-- 20261111152103, Avaliacao desde 20260925152119) -- GRANT sozinho nao
-- basta, precisa de politica que cubra o comando (mesma classe de bug
-- real encontrada e corrigida em Pagamento/Repasse na migration
-- 20261204140000).

-- --- Fornecedor: app_service grava reputationScore (ReputacaoService) ---
GRANT UPDATE ("reputationScore") ON "Fornecedor" TO app_service;

CREATE POLICY fornecedor_update_service ON "Fornecedor"
  FOR UPDATE TO app_service USING (true) WITH CHECK (true);

-- --- Avaliacao: app_service le (pra analisar sentimento) e grava sentimentScore ---
GRANT SELECT, UPDATE ("sentimentScore") ON "Avaliacao" TO app_service;

CREATE POLICY avaliacao_select_service ON "Avaliacao"
  FOR SELECT TO app_service USING (true);

CREATE POLICY avaliacao_update_service ON "Avaliacao"
  FOR UPDATE TO app_service USING (true) WITH CHECK (true);
