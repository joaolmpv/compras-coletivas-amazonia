/*
  Warnings:

  - Added the required column `fornecedorId` to the `Lote` table without a default value. This is not possible if the table is not empty.

*/
-- AlterEnum
ALTER TYPE "StatusLote" ADD VALUE 'CANDIDATO';

-- AlterTable
ALTER TABLE "Lote" ADD COLUMN     "fornecedorId" TEXT NOT NULL;

-- AddForeignKey
ALTER TABLE "Lote" ADD CONSTRAINT "Lote_produtoId_fornecedorId_fkey" FOREIGN KEY ("produtoId", "fornecedorId") REFERENCES "Produto"("id", "fornecedorId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================
-- E4 passo 4.4: estado CANDIDATO + confirmacao/recusa do fornecedor.
-- =============================================================================

-- Trigger de transicao -- distinto da RLS (RLS garante QUEM, isto garante
-- QUAL transicao e valida). Sem isto, desde o passo 4.1 app_admin podia
-- setar qualquer status/motivoCancelamento sem checagem alguma. So as
-- transicoes que esta etapa (e o passo 4.1, pro ADMIN_OVERRIDE) de fato
-- tornam possiveis -- FECHADO/DESPACHADO/ENTREGUE ainda nao tem nenhuma
-- via de chegar la, entao nada precisa permitir isso ainda. Funcao pode
-- ganhar mais pares em CREATE OR REPLACE nos passos 4.5/4.6 (nunca
-- editando esta migration ja aplicada).
CREATE FUNCTION fn_lote_valida_transicao()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status = OLD.status THEN
    RETURN NEW; -- sem mudanca de status, nada a validar aqui
  END IF;

  IF OLD.status = 'CANDIDATO' AND NEW.status = 'ABERTO' AND NEW."motivoCancelamento" IS NULL THEN
    RETURN NEW; -- confirmar
  END IF;

  IF OLD.status = 'CANDIDATO' AND NEW.status = 'CANCELADO'
     AND NEW."motivoCancelamento" IN ('FORNECEDOR_RECUSOU', 'ADMIN_OVERRIDE') THEN
    RETURN NEW; -- recusar (fornecedor) ou override (admin)
  END IF;

  IF OLD.status = 'ABERTO' AND NEW.status = 'CANCELADO' AND NEW."motivoCancelamento" = 'ADMIN_OVERRIDE' THEN
    RETURN NEW; -- override (admin) -- ja era possivel desde o passo 4.1, sem validacao; agora valida
  END IF;

  RAISE EXCEPTION 'transicao de status invalida: % -> % (motivo: %)', OLD.status, NEW.status, NEW."motivoCancelamento";
END;
$$;

CREATE TRIGGER trg_lote_valida_transicao
  BEFORE UPDATE ON "Lote"
  FOR EACH ROW EXECUTE FUNCTION fn_lote_valida_transicao();

-- RLS: app_fornecedor so ve/transiciona os proprios lotes (fornecedorId
-- denormalizado acima). Mesmas colunas de UPDATE que app_admin ja tem
-- (status, motivoCancelamento) -- nunca produtoId/hubId/totalVolumeM3/etc.
CREATE POLICY lote_select_fornecedor ON "Lote"
  FOR SELECT TO app_fornecedor
  USING ("fornecedorId" = current_setting('app.fornecedor_id', true));

CREATE POLICY lote_update_fornecedor ON "Lote"
  FOR UPDATE TO app_fornecedor
  USING ("fornecedorId" = current_setting('app.fornecedor_id', true))
  WITH CHECK ("fornecedorId" = current_setting('app.fornecedor_id', true));

GRANT SELECT ON "Lote" TO app_fornecedor;
GRANT UPDATE ("status", "motivoCancelamento") ON "Lote" TO app_fornecedor;

-- =============================================================================
-- Correcao do calculo de m3 em fn_breakdown_lote -- adiada de proposito na
-- migration 20261123160000 ("Conversao pra m3 de verdade... fica para
-- quando o endpoint de breakdown for exposto na aplicacao (E4)"). Agora
-- que a E4 chegou: a saida ganha volume_m3 (quantidade x
-- produto.volumePorUnidadeM3), calculado, nunca armazenado -- ao lado de
-- "quantidade" (unidade comercial), nao no lugar dela. OE3 precisa das
-- DUAS pro comprador reproduzir a conta a mao: a quantidade que ele
-- reconhece ("10 sacos") e o volume real usado no rateio proporcional.
--
-- DROP + CREATE (nao CREATE OR REPLACE) de novo -- acrescentar uma
-- coluna em RETURNS TABLE tambem conta como mudanca de tipo de retorno
-- pra CREATE OR REPLACE. Ownership/grants reaplicados identicos.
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
    pl."costShare"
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
    EXECUTE 'GRANT EXECUTE ON FUNCTION fn_breakdown_lote(text) TO app_comprador';
  END IF;
END
$$;
