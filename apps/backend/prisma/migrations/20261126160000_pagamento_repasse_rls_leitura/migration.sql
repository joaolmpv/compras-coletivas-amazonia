-- E4 passo 4.6 (escopo reduzido): RLS + leitura em Pagamento/Repasse
-- (tabelas ja existentes da E1). Sem criar Pagamento/Repasse de verdade
-- ainda -- isso depende de FECHADO/DESPACHADO/ENTREGUE em Lote, que nao
-- existe (fica para a E5, ver CLAUDE.md secao 10 -- as 2 decisoes de
-- produto que bloqueavam o escrow completo foram resolvidas em
-- 26/11/2026: FECHADO e irreversivel, Pagamento nasce RETIDO na adesao).

-- --- Pagamento ---------------------------------------------------------
ALTER TABLE "Pagamento" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Pagamento" FORCE ROW LEVEL SECURITY;

-- app_service ja tinha GRANT (E1) -- FORCE RLS exige politica tambem,
-- senao o acesso que ja existia quebraria.
CREATE POLICY pagamento_select_service ON "Pagamento"
  FOR SELECT TO app_service USING (true);

CREATE POLICY pagamento_select_admin ON "Pagamento"
  FOR SELECT TO app_admin USING (true);
GRANT SELECT ON "Pagamento" TO app_admin;

-- app_definer precisa ver TODAS as linhas (fn_pagamento_comprador abaixo
-- filtra pelo proprio comprador internamente, nao a politica) -- mesmo
-- padrao de app_definer_select em PedidoLote (migration 20261029191856).
CREATE POLICY pagamento_select_definer ON "Pagamento"
  FOR SELECT TO app_definer USING (true);
GRANT SELECT ON "Pagamento" TO app_definer;

-- Sem GRANT de tabela pro app_comprador -- acesso so via a funcao abaixo
-- (Pagamento nao tem compradorId direto; subselect em RLS quebraria o
-- padrao do projeto -- nunca usado em nenhuma politica ate hoje).
CREATE FUNCTION fn_pagamento_comprador(p_lote_id text)
RETURNS TABLE (
  id text,
  status "StatusPagamento",
  valor double precision,
  "gatewayRef" text,
  "createdAt" timestamp,
  "updatedAt" timestamp
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_comprador_id text;
BEGIN
  v_comprador_id := NULLIF(current_setting('app.comprador_id', true), '');
  IF v_comprador_id IS NULL THEN
    RETURN; -- fail-closed
  END IF;

  RETURN QUERY
  SELECT pg.id, pg.status, pg.valor, pg."gatewayRef", pg."createdAt", pg."updatedAt"
  FROM public."Pagamento" pg
  JOIN public."PedidoLote" pl ON pl.id = pg."pedidoLoteId"
  WHERE pl."loteId" = p_lote_id AND pl."compradorId" = v_comprador_id;
END;
$$;

ALTER FUNCTION fn_pagamento_comprador(text) OWNER TO app_definer;
REVOKE ALL ON FUNCTION fn_pagamento_comprador(text) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_comprador') THEN
    GRANT EXECUTE ON FUNCTION fn_pagamento_comprador(text) TO app_comprador;
  END IF;
END $$;

-- --- Repasse ------------------------------------------------------------
ALTER TABLE "Repasse" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Repasse" FORCE ROW LEVEL SECURITY;

CREATE POLICY repasse_select_service ON "Repasse"
  FOR SELECT TO app_service USING (true);

CREATE POLICY repasse_select_admin ON "Repasse"
  FOR SELECT TO app_admin USING (true);
GRANT SELECT ON "Repasse" TO app_admin;

-- fornecedorId ja e denormalizado no schema -- politica direta, mesmo
-- padrao de lote_select_fornecedor.
CREATE POLICY repasse_select_fornecedor ON "Repasse"
  FOR SELECT TO app_fornecedor
  USING ("fornecedorId" = current_setting('app.fornecedor_id', true));
GRANT SELECT ON "Repasse" TO app_fornecedor;
