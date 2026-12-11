-- E7 (SSE) -- lacuna registrada em CLAUDE.md secao 10: "comprador nao e
-- avisado hoje" quando o job de casamento abre um Lote pra ele.
-- IntencaoCompra nunca guardou um link de volta pro Lote em que foi
-- casada (so o status virava CASADA) -- sem isso, no momento em que o
-- Lote passa CANDIDATO->ABERTO (LotesService.confirmar) nao ha nenhuma
-- forma de descobrir "quem sao os compradores interessados", porque
-- ainda nao existe PedidoLote nenhum (adesao so acontece depois de
-- ABERTO).
ALTER TABLE "IntencaoCompra" ADD COLUMN "loteId" TEXT;

ALTER TABLE "IntencaoCompra"
  ADD CONSTRAINT "IntencaoCompra_loteId_fkey"
  FOREIGN KEY ("loteId") REFERENCES "Lote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "IntencaoCompra_loteId_idx" ON "IntencaoCompra"("loteId");

-- app_service ja tem GRANT UPDATE ("status") + a policy de linha
-- intencaocompra_update_service (FOR UPDATE USING (true) WITH CHECK (true),
-- migration 20261130130000) -- a policy nao restringe coluna, so o GRANT
-- faz isso. So precisa estender o GRANT pra cobrir a coluna nova; nenhuma
-- policy nova necessaria.
GRANT UPDATE ("loteId") ON "IntencaoCompra" TO app_service;
