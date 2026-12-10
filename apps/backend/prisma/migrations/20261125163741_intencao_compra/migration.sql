-- CreateEnum
CREATE TYPE "StatusIntencaoCompra" AS ENUM ('ATIVA', 'EXPIRADA', 'CASADA');

-- CreateTable
CREATE TABLE "IntencaoCompra" (
    "id" TEXT NOT NULL,
    "compradorId" TEXT NOT NULL,
    "produtoId" TEXT NOT NULL,
    "hubId" TEXT NOT NULL,
    "quantidade" DOUBLE PRECISION NOT NULL,
    "vigenciaFim" TIMESTAMP(3) NOT NULL,
    "status" "StatusIntencaoCompra" NOT NULL DEFAULT 'ATIVA',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IntencaoCompra_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "IntencaoCompra" ADD CONSTRAINT "IntencaoCompra_compradorId_fkey" FOREIGN KEY ("compradorId") REFERENCES "Comprador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntencaoCompra" ADD CONSTRAINT "IntencaoCompra_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntencaoCompra" ADD CONSTRAINT "IntencaoCompra_hubId_fkey" FOREIGN KEY ("hubId") REFERENCES "HubLogistico"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Passo 4.3 (E4, D-B): comprador registra intencao de compra, sem
-- compromisso financeiro. CHECK e RLS seguem exatamente os mesmos
-- padroes ja usados pra PedidoLote/Avaliacao/DisponibilidadeFornecedor.
ALTER TABLE "IntencaoCompra" ADD CONSTRAINT "IntencaoCompra_quantidade_positiva" CHECK ("quantidade" > 0);

ALTER TABLE "IntencaoCompra" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "IntencaoCompra" FORCE ROW LEVEL SECURITY;

-- Comprador: so vê/cria/cancela as proprias -- mesmo padrao de
-- pedidolote_own/avaliacao_own (migration 20260925152119). Sem UPDATE --
-- nao ha "editar intencao" no escopo, so criar/cancelar (DELETE).
CREATE POLICY intencaocompra_own ON "IntencaoCompra"
  FOR SELECT
  USING ("compradorId" = current_setting('app.comprador_id', true));

CREATE POLICY intencaocompra_own_insert ON "IntencaoCompra"
  FOR INSERT
  WITH CHECK ("compradorId" = current_setting('app.comprador_id', true));

CREATE POLICY intencaocompra_own_delete ON "IntencaoCompra"
  FOR DELETE
  USING ("compradorId" = current_setting('app.comprador_id', true));

-- app_service: SO SELECT de todas, preparado pro job de casamento da E5
-- (ainda nao implementado) -- sem UPDATE/DELETE ainda, isso entra com a
-- E5 e seu proprio teste (mesmo principio ja seguido pra app_service
-- desde a E1: GRANT por etapa que de fato usa, nao preemptivo).
CREATE POLICY intencaocompra_app_service ON "IntencaoCompra"
  FOR SELECT TO app_service USING (true);

-- GRANT por coluna no INSERT: "status" fica de fora -- nasce ATIVA pelo
-- DEFAULT, nunca informado pelo comprador (mesmo padrao de
-- PedidoLote.costShare/Avaliacao.sentimentScore).
GRANT SELECT, DELETE ON "IntencaoCompra" TO app_comprador;
GRANT INSERT ("id", "compradorId", "produtoId", "hubId", "quantidade", "vigenciaFim", "createdAt")
  ON "IntencaoCompra" TO app_comprador;

GRANT SELECT ON "IntencaoCompra" TO app_service;
