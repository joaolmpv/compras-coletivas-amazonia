-- F3 (frontend: reputacao) estava bloqueado: fn_avaliacao_requer_entregue
-- (migration 20261112140512) so permite Avaliacao com Lote ENTREGUE ou
-- CANCELADO/FORNECEDOR_NAO_DESPACHOU, mas nada no sistema levava um Lote a
-- esses estados -- so existiam as transicoes CANDIDATO->ABERTO/CANCELADO
-- (E4 passo 4.4). Esta migration acrescenta as transicoes que faltam
-- (fechamento simulado, sem logistica real) e corrige uma lacuna separada
-- (Avaliacao.rating nunca teve CHECK no banco, so no comentario do schema).

-- =============================================================================
-- fn_lote_valida_transicao -- CREATE OR REPLACE (nunca editar a migration
-- 20261126130611 ja aplicada). Mesma funcao, 4 pares novos:
--   ABERTO -> FECHADO            (fornecedor fecha o lote)
--   FECHADO -> DESPACHADO        (fornecedor despacha)
--   DESPACHADO -> ENTREGUE       (confirmacao de entrega, simulada)
--   FECHADO -> CANCELADO (motivo FORNECEDOR_NAO_DESPACHOU) -- fornecedor
--     fechou mas nao despachou de fato (nao a partir de DESPACHADO, que ja
--     significa que despachou)
-- =============================================================================
CREATE OR REPLACE FUNCTION fn_lote_valida_transicao()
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
    RETURN NEW; -- override (admin)
  END IF;

  IF OLD.status = 'ABERTO' AND NEW.status = 'FECHADO' THEN
    RETURN NEW; -- fechamento (fornecedor) -- F3
  END IF;

  IF OLD.status = 'FECHADO' AND NEW.status = 'DESPACHADO' THEN
    RETURN NEW; -- despacho (fornecedor) -- F3
  END IF;

  IF OLD.status = 'DESPACHADO' AND NEW.status = 'ENTREGUE' THEN
    RETURN NEW; -- entrega confirmada (simulada) -- F3
  END IF;

  IF OLD.status = 'FECHADO' AND NEW.status = 'CANCELADO' AND NEW."motivoCancelamento" = 'FORNECEDOR_NAO_DESPACHOU' THEN
    RETURN NEW; -- fechou mas nao despachou -- F3
  END IF;

  RAISE EXCEPTION 'transicao de status invalida: % -> % (motivo: %)', OLD.status, NEW.status, NEW."motivoCancelamento";
END;
$$;

-- =============================================================================
-- app_service precisa fazer a transicao de status ELE MESMO (nao o
-- app_fornecedor, que so tem GRANT UPDATE em status/motivoCancelamento) --
-- o fechamento tambem grava totalCost, e o despacho grava dispatchDate, e
-- as duas colunas exigem privilegio que so o backend (app_service) tem
-- hoje em Pagamento/Repasse/PedidoLote.costShare (ver migrations
-- 20261029191836 e 20261029203109 -- ja previstas, nenhum GRANT novo
-- precisou ser acrescentado nelas). Mesmo padrao de app_service em
-- CasamentoService: transacao PROPRIA (SET LOCAL ROLE app_service),
-- disparada de dentro do metodo do LotesService, depois de confirmar via
-- RLS (app_fornecedor) que quem pediu e o dono do lote.
GRANT UPDATE ("status", "motivoCancelamento", "totalCost", "dispatchDate") ON "Lote" TO app_service;

CREATE POLICY lote_update_service ON "Lote"
  FOR UPDATE TO app_service USING (true) WITH CHECK (true);

-- =============================================================================
-- Avaliacao.rating: documentado como "1 a 5" no comentario do schema desde
-- a E1, mas nunca teve CHECK constraint no banco -- so "INTEGER NOT NULL".
-- Achado ao revisar a tabela pra habilitar POST /avaliacoes (F3).
-- =============================================================================
ALTER TABLE "Avaliacao" ADD CONSTRAINT "Avaliacao_rating_range" CHECK ("rating" BETWEEN 1 AND 5);

-- =============================================================================
-- Avaliacao: "historico de avaliacoes publicas" (F3, roadmap) exige que
-- QUALQUER UM veja as avaliacoes de um fornecedor, nao so o proprio
-- comprador que escreveu (avaliacao_own, migration 20260925152119,
-- continua valendo -- politicas permissivas se somam em OR, entao esta
-- nao remove aquela, so adiciona visibilidade). GRANT SELECT em Avaliacao
-- pra app_comprador ja existe desde a mesma migration (sem GRANT novo
-- aqui) -- so faltava a politica. A rota publica (GET /avaliacoes) so
-- seleciona rating/comment/createdAt na aplicacao, nunca compradorId --
-- quem escreveu continua privado, so o conteudo da avaliacao fica
-- publico (mesmo espirito de anonimizacao do fn_breakdown_lote).
CREATE POLICY avaliacao_select_publico ON "Avaliacao"
  FOR SELECT TO app_comprador USING (true);
