-- Achado real antes de qualquer linha de auditoria existir de verdade
-- (ainda nao ha nenhum ponto da aplicacao chamando fn_registrar_auditoria):
-- o cast "timestamptz::text" usado no hash (v_created_at::text) depende
-- do GUC TimeZone da SESSAO que chama a funcao -- se a insercao rodar
-- numa sessao com TimeZone diferente da sessao que depois VERIFICA a
-- cadeia (AuditoriaService.verificarCadeia), o hash recalculado nunca
-- vai bater, mesmo sem nenhuma violacao real -- falso positivo de
-- integridade quebrada.
--
-- Fix: fixa TimeZone='UTC' na propria funcao (SET adicional, igual ao
-- SET search_path ja existente) -- o calculo do hash passa a ser
-- deterministico independente da sessao que chama. O lado que VERIFICA
-- (TypeScript) faz o mesmo (`SET LOCAL TIME ZONE 'UTC'` antes do SELECT
-- que le "createdAt"::text), garantindo a mesma string nos dois lados.
--
-- CREATE OR REPLACE (nao editar a migration 20261209120000 ja aplicada).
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
  v_created_at timestamptz := now();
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

-- CREATE OR REPLACE preserva owner/grants existentes -- sem precisar
-- repetir ALTER OWNER/GRANT EXECUTE.
