-- E5 (job de casamento, 28/11/2026): categoria de Produto + documentacao
-- simulada em Lote (categoria SENSIVEL) + tabela de documento ficticio.
-- Grants/RLS novos para app_service -- e quem roda o job -- em Produto,
-- Fornecedor, Lote e IntencaoCompra ("GRANT por etapa que de fato usa",
-- mesmo principio seguido desde a E1).

-- CreateEnum
CREATE TYPE "CategoriaProduto" AS ENUM ('GERAL', 'PERECIVEL', 'SENSIVEL', 'ALTO_VALOR');

-- AlterTable
ALTER TABLE "Lote" ADD COLUMN     "documentacaoSimulada" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Produto" ADD COLUMN     "categoria" "CategoriaProduto" NOT NULL DEFAULT 'GERAL';

-- CreateTable
CREATE TABLE "DocumentoSimulado" (
    "id" TEXT NOT NULL,
    "loteId" TEXT NOT NULL,
    "conteudo" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentoSimulado_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DocumentoSimulado_loteId_key" ON "DocumentoSimulado"("loteId");

-- AddForeignKey
ALTER TABLE "DocumentoSimulado" ADD CONSTRAINT "DocumentoSimulado_loteId_fkey" FOREIGN KEY ("loteId") REFERENCES "Lote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================
-- Trigger estrutural: lote de categoria SENSIVEL so pode NASCER CANDIDATO
-- com documentacaoSimulada=true. So precisa checar no INSERT -- CANDIDATO
-- nunca e alvo de UPDATE (so de saida, ver fn_lote_valida_transicao:
-- CANDIDATO->ABERTO/CANCELADO, nunca ->CANDIDATO).
-- =============================================================================
CREATE FUNCTION fn_lote_sensivel_requer_documentacao()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_categoria "CategoriaProduto";
BEGIN
  IF NEW.status = 'CANDIDATO' THEN
    SELECT categoria INTO v_categoria FROM public."Produto" WHERE id = NEW."produtoId";
    IF v_categoria = 'SENSIVEL' AND NOT NEW."documentacaoSimulada" THEN
      RAISE EXCEPTION 'lote SENSIVEL requer documentacaoSimulada=true antes de virar CANDIDATO';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_lote_sensivel_requer_documentacao
  BEFORE INSERT ON "Lote"
  FOR EACH ROW
  EXECUTE FUNCTION fn_lote_sensivel_requer_documentacao();

-- =============================================================================
-- DocumentoSimulado: RLS -- so app_service cria (o job), so app_admin le
-- (auditoria/consulta). Sem acesso de comprador/fornecedor -- nao faz
-- parte do contrato desta etapa.
-- =============================================================================
ALTER TABLE "DocumentoSimulado" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DocumentoSimulado" FORCE ROW LEVEL SECURITY;

CREATE POLICY documentosimulado_insert_service ON "DocumentoSimulado"
  FOR INSERT TO app_service WITH CHECK (true);
GRANT INSERT ON "DocumentoSimulado" TO app_service;

CREATE POLICY documentosimulado_select_admin ON "DocumentoSimulado"
  FOR SELECT TO app_admin USING (true);
GRANT SELECT ON "DocumentoSimulado" TO app_admin;

-- =============================================================================
-- app_service ainda nao tinha NENHUM grant em Produto/Fornecedor/Lote --
-- o job de casamento precisa ler categoria/reputacao e criar o Lote
-- CANDIDATO. Sem policy de UPDATE/DELETE em Lote pro app_service -- o job
-- so cria, nunca edita/cancela (isso continua exclusivo de
-- fornecedor/admin).
-- =============================================================================
GRANT SELECT ON "Produto" TO app_service;
GRANT SELECT ON "Fornecedor" TO app_service;

GRANT SELECT, INSERT ON "Lote" TO app_service;
CREATE POLICY lote_select_service ON "Lote"
  FOR SELECT TO app_service USING (true);
CREATE POLICY lote_insert_service ON "Lote"
  FOR INSERT TO app_service WITH CHECK (true);

-- =============================================================================
-- IntencaoCompra: app_service ja tinha SELECT (preparado desde o passo
-- 4.3 -- "preparado pro job de casamento da E5, ainda nao implementado").
-- Agora que a E5 chegou, ganha UPDATE pra marcar CASADA apos o match.
-- =============================================================================
GRANT UPDATE ("status") ON "IntencaoCompra" TO app_service;
CREATE POLICY intencaocompra_update_service ON "IntencaoCompra"
  FOR UPDATE TO app_service USING (true) WITH CHECK (true);
