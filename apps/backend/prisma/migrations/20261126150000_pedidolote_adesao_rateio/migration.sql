-- E4 passo 4.5: adesao do comprador (PedidoLote) e rateio proporcional.

-- 1. D-C: totalVolumeM3 -> totalQuantidade (Decimal) -- renomeado/retipado
-- agora porque nada no codigo le/escreve essa coluna ainda (grep confirma
-- zero usos fora de schema/migrations) -- rename sem risco de dado. Fica
-- sem uso ativo: manutencao do agregado + checagem contra
-- HubLogistico.capacityM3 ficam para a E5 (job de casamento, ver CLAUDE.md
-- secao 10 -- lacunas conhecidas).
ALTER TABLE "Lote" RENAME COLUMN "totalVolumeM3" TO "totalQuantidade";
ALTER TABLE "Lote" ALTER COLUMN "totalQuantidade" TYPE DECIMAL(65,30)
  USING "totalQuantidade"::DECIMAL(65,30);
ALTER TABLE "Lote" ALTER COLUMN "totalQuantidade" SET DEFAULT 0;

-- 2. Adesao (PedidoLote) so em lote ABERTO -- estrutural (RLS garante
-- QUEM, este trigger garante QUAL estado, mesmo padrao de
-- fn_lote_valida_transicao). app_comprador ja tem GRANT SELECT em Lote
-- desde a E1 -- funcao nao-SECURITY DEFINER roda com privilegio de quem
-- chama, sem GRANT novo.
CREATE FUNCTION fn_pedidolote_requer_lote_aberto()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_status "StatusLote";
BEGIN
  SELECT status INTO v_status FROM public."Lote" WHERE id = NEW."loteId";
  IF v_status IS DISTINCT FROM 'ABERTO' THEN
    RAISE EXCEPTION 'adesao (PedidoLote) so e permitida em lote ABERTO (status atual: %)', v_status;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_pedidolote_requer_lote_aberto
  BEFORE INSERT ON "PedidoLote"
  FOR EACH ROW
  EXECUTE FUNCTION fn_pedidolote_requer_lote_aberto();

-- 3. fn_breakdown_lote: cost_share passa a ser CALCULADO (totalCost x
-- quantidade / soma(quantidade) no lote), nao mais o valor armazenado
-- (hoje sempre NULL -- so seria preenchido por app_service "no
-- fechamento", mecanismo que ainda nao existe). Null-safe: se
-- Lote.totalCost ainda e NULL (lote aberto, custo do frete desconhecido),
-- cost_share volta NULL -- quantidade/volume_m3 continuam aparecendo.
-- DROP + CREATE (nao CREATE OR REPLACE) porque so muda o CORPO, nao a
-- assinatura -- CREATE OR REPLACE bastaria aqui, mas o padrao do projeto
-- (ver migration 20261126130611) e sempre recriar do zero quando
-- qualquer coisa em RETURNS TABLE ou logica central muda, pra nunca
-- depender de estado anterior da funcao.
DROP FUNCTION fn_breakdown_lote(text);

CREATE FUNCTION fn_breakdown_lote(p_lote_id text)
RETURNS TABLE (
  comprador_id text,
  quantidade double precision,
  volume_m3 double precision,
  cost_share double precision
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

  IF NOT EXISTS (
    SELECT 1 FROM public."PedidoLote" pl
    WHERE pl."loteId" = p_lote_id AND pl."compradorId" = v_comprador_id
  ) THEN
    RETURN; -- comprador nao participa deste lote
  END IF;

  RETURN QUERY
  SELECT
    CASE
      WHEN pl."compradorId" = v_comprador_id THEN pl."compradorId"
      ELSE NULL
    END,
    pl."quantidade",
    pl."quantidade" * p."volumePorUnidadeM3",
    CASE
      WHEN l."totalCost" IS NULL THEN NULL
      ELSE l."totalCost" * pl."quantidade" / SUM(pl."quantidade") OVER ()
    END
  FROM public."PedidoLote" pl
  JOIN public."Lote" l ON l.id = pl."loteId"
  JOIN public."Produto" p ON p.id = l."produtoId"
  WHERE pl."loteId" = p_lote_id;
END;
$$;

ALTER FUNCTION fn_breakdown_lote(text) OWNER TO app_definer;
REVOKE ALL ON FUNCTION fn_breakdown_lote(text) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_comprador') THEN
    GRANT EXECUTE ON FUNCTION fn_breakdown_lote(text) TO app_comprador;
  END IF;
END $$;

-- 4. GET /admin/lotes/:id/breakdown (admin) nao usa fn_breakdown_lote --
-- sem anonimizacao/sessao de app.comprador_id, admin ve tudo por design
-- (D-E) -- query direta via Prisma, calculo em TS. Lote/PedidoLote ja
-- concedidos ao app_admin (migration 20261123170000); falta so Produto
-- (precisa de volumePorUnidadeM3 pro volume_m3 do breakdown).
GRANT SELECT ON "Produto" TO app_admin;
