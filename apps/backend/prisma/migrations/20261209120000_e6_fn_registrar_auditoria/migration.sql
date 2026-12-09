-- E6 (auditoria) -- resolve a pergunta em aberto desde a E1
-- (docs/design-backend.md secao "Pergunta em aberto para a E6"): quem le
-- o hashAtual da ultima linha pra calcular o proximo elo da cadeia, se
-- app_service/app_auth so tem INSERT em LogAuditoria (nunca SELECT)?
-- Opcao B escolhida (aprovada pelo usuario em 09/12/2026): funcao
-- SECURITY DEFINER, mesmo padrao ja usado em fn_breakdown_lote/
-- fn_pagamento_comprador -- dona app_definer (role que ja existe, sem
-- LOGIN, sem BYPASSRLS), que ganha SELECT+INSERT em LogAuditoria SO pra
-- esta funcao poder operar; app_service/app_auth ganham apenas EXECUTE,
-- nunca SELECT direto na tabela.
--
-- pg_advisory_xact_lock serializa inserções concorrentes -- sem isso,
-- duas transacoes lendo o "hashAtual mais recente" ao mesmo tempo
-- poderiam calcular dois proximos elos como se fossem o mesmo, bifurcando
-- a cadeia (docs/design-backend.md secao 6). O lock e liberado
-- automaticamente no fim da transacao que chamou a funcao (xact, nao
-- session).
--
-- Formula do hash (ja documentada desde a E1, nunca implementada):
-- sha256(hashAnterior || entidade || entidadeId || acao || dadosDepois || createdAt).
-- Genesis (primeira linha da cadeia, sem hashAnterior real): 64 zeros,
-- mesmo tamanho de um hex sha256, documentado aqui pra quem for verificar
-- a cadeia do zero (AuditoriaService.verificarCadeia, TS) saber o valor
-- esperado sem precisar inferir.
GRANT SELECT, INSERT ON "LogAuditoria" TO app_definer;

CREATE FUNCTION fn_registrar_auditoria(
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
    v_hash_anterior := repeat('0', 64); -- genesis da cadeia
  END IF;

  v_hash_atual := encode(
    sha256(
      (v_hash_anterior || p_entidade || p_entidade_id || p_acao || p_dados_depois::text || v_created_at::text)::bytea
    ),
    'hex'
  );

  -- id gerado aqui como uuid (gen_random_uuid(), nucleo do Postgres desde
  -- a v16), nao cuid como o resto do schema (que e gerado em TS pelo
  -- Prisma) -- esta linha nasce dentro do Postgres, nunca via
  -- tx.logAuditoria.create() da aplicacao. "id" e so String @id, sem
  -- formato exigido, e esta linha nunca e referenciada por FK -- sem
  -- efeito pratico, so uma inconsistencia cosmetica documentada aqui.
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

-- ALTER ... OWNER TO exige que o NOVO dono tenha CREATE no schema de
-- destino (regra do Postgres, independente de ser SECURITY DEFINER) --
-- app_definer teve esse privilegio revogado apos a migration que criou
-- fn_breakdown_lote (mesmo padrao, resolvido na epoca via SQL Editor
-- manual; aqui resolvido DENTRO da propria migration, pra nao precisar
-- de passo manual em deploys futuros). Concede so pra esta transferencia
-- de ownership, revoga imediatamente depois -- app_definer nunca fica
-- com CREATE parado em schema nenhum.
GRANT CREATE ON SCHEMA public TO app_definer;
ALTER FUNCTION fn_registrar_auditoria(text, text, text, text, jsonb, text, text) OWNER TO app_definer;
REVOKE CREATE ON SCHEMA public FROM app_definer;
REVOKE ALL ON FUNCTION fn_registrar_auditoria(text, text, text, text, jsonb, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_registrar_auditoria(text, text, text, text, jsonb, text, text) TO app_service, app_auth;

-- app_admin ja segue o desenho "ve tudo" (D-E) -- precisa de SELECT
-- direto (sem funcao) pro endpoint de verificacao de integridade
-- (GET /admin/auditoria/verificar) poder ler a cadeia inteira e
-- recalcular/comparar.
GRANT SELECT ON "LogAuditoria" TO app_admin;
