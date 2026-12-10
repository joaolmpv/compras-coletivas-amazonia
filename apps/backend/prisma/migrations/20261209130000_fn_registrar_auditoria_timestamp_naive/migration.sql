-- Achado real (pego pelo proprio caso 24d de prisma/tests/rls-isolation.sql,
-- ANTES de qualquer linha real existir em produção): a migration anterior
-- (20261209121000) fixou TimeZone='UTC' na funcao assumindo que isso
-- bastava pra tornar "v_created_at::text" reproduzivel depois -- mas
-- "LogAuditoria"."createdAt" e timestamp(3) SEM timezone (mapeamento
-- padrao do Prisma pra DateTime, sem @db.Timestamptz). v_created_at era
-- declarada timestamptz; seu "::text" (usado no calculo do hash) inclui o
-- offset ("...+00"), mas o INSERT faz um cast implicito timestamptz->timestamp
-- (perde o offset) antes de gravar -- qualquer releitura futura de
-- "createdAt"::text (em QUALQUER TimeZone de sessao, porque o tipo
-- armazenado nao tem mais zona) nunca vai ter o "+00" que entrou no hash
-- original. Nao era um problema de timezone do CALLER -- era o hash sendo
-- calculado sobre uma representacao textual (com offset) diferente da que
-- fica gravada (sem offset), pra sempre.
--
-- Fix: v_created_at passa a ser timestamp (sem tz) desde a declaracao --
-- mesmo tipo exato da coluna, atribuido via "now()::timestamp" (ainda
-- depende do TimeZone da SESSAO nesse instante de conversao -- por isso o
-- SET "TimeZone" = 'UTC' da migration anterior continua necessario e e
-- mantido aqui). A partir dai, "v_created_at::text" e literalmente a
-- mesma string que vai pro INSERT e que uma releitura futura de
-- "createdAt"::text vai devolver, em qualquer sessao.
--
-- (Um segundo achado -- precisao timestamp(3) vs microssegundos -- so
-- apareceu DEPOIS deste fix ja aplicado; corrigido em migration propria,
-- 20261209140000, em vez de editar esta aqui.)
--
-- CREATE OR REPLACE (nao editar as migrations 20261209120000/20261209121000
-- ja aplicadas).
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
  v_created_at timestamp := now()::timestamp;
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
