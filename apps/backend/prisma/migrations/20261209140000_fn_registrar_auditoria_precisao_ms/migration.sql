-- Segundo achado real do caso 24d (prisma/tests/rls-isolation.sql) -- a
-- migration anterior (20261209130000) corrigiu o tipo (timestamp sem tz,
-- igual a coluna), mas o caso 24d CONTINUOU falhando: "LogAuditoria"."createdAt"
-- e timestamp(3) (milissegundos), e v_created_at (declarada so "timestamp",
-- sem precisao explicita) fica com a precisao PADRAO do tipo em PL/pgSQL --
-- microssegundos. O hash era calculado sobre "v_created_at::text" com
-- microssegundos (ex: "17:49:46.228473"), mas a COLUNA arredonda pra
-- milissegundos ao gravar ("17:49:46.228") -- uma releitura futura nunca
-- bate com o que entrou no hash original, de novo, independente de
-- timezone.
--
-- Fix: v_created_at declarada timestamp(3) (mesma precisao da coluna) --
-- o arredondamento pra milissegundos acontece ANTES do hash ser
-- calculado, nao depois (no INSERT). A partir daqui, hash calculado ==
-- hash recalculavel de uma releitura, confirmado pelo caso 24d passando.
--
-- CREATE OR REPLACE (nao editar 20261209120000/121000/130000 ja aplicadas).
CREATE OR REPLACE FUNCTION fn_registrar_auditoria(
  p_entidade text,
  p_entidade_id text,
  p_acao text,
  p_ator_id text,
  p_dados_depois jsonb,
  p_versao_algoritmo text DEFAULT NULL,
  p_hash_entrada text DEFAULT NULL
)
RETURNS "LogAuditoria"
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET "TimeZone" = 'UTC'
AS $$
DECLARE
  v_hash_anterior text;
  v_created_at timestamp(3) := now()::timestamp(3);
  v_hash_atual text;
  v_linha "LogAuditoria";
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('log_auditoria'));

  SELECT "hashAtual" INTO v_hash_anterior
    FROM "LogAuditoria"
    ORDER BY "createdAt" DESC, id DESC
    LIMIT 1;

  IF v_hash_anterior IS NULL THEN
    v_hash_anterior := repeat('0', 64);
  END IF;

  v_hash_atual := encode(
    sha256(
      (v_hash_anterior || p_entidade || p_entidade_id || p_acao || p_dados_depois::text || v_created_at::text)::bytea
    ),
    'hex'
  );

  INSERT INTO "LogAuditoria" (
    id, entidade, "entidadeId", acao, "atorId", "versaoAlgoritmo",
    "hashEntrada", "dadosDepois", "hashAnterior", "hashAtual", "createdAt"
  ) VALUES (
    gen_random_uuid()::text, p_entidade, p_entidade_id, p_acao, p_ator_id, p_versao_algoritmo,
    p_hash_entrada, p_dados_depois, v_hash_anterior, v_hash_atual, v_created_at
  ) RETURNING * INTO v_linha;

  RETURN v_linha;
END;
$$;

-- CREATE OR REPLACE preserva owner/grants existentes.
