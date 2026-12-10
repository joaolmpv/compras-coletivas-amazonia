-- Achado real: smoke test rodando os e2e de verdade (varios workers Jest
-- em paralelo, cada um com sua propria conexao/transacao) contra o banco
-- local mostrou AuditoriaService.verificarCadeia devolvendo integra=false
-- em dados 100% legitimos (nenhuma linha adulterada) -- a cadeia estava
-- genuinamente fora de ordem.
--
-- Causa: v_created_at usava "now()", que fica CONGELADO no inicio da
-- TRANSACAO inteira (nao do momento em que a funcao roda) -- e pior,
-- estava inicializada no proprio DECLARE, ou seja, calculada ANTES até de
-- `PERFORM pg_advisory_xact_lock(...)` ser executado. O lock advisory
-- serializa a ORDEM DE EXECUCAO da secao critica (ler o ultimo hashAtual +
-- inserir), mas "now()" nao reflete essa ordem: duas transacoes
-- concorrentes, uma que comecou mais cedo mas fez mais trabalho antes de
-- chamar esta funcao (ex: LotesService.fechar, que roda varias queries
-- antes do registrar()), podem inserir fora de ordem relativo aos seus
-- proprios "createdAt" congelados -- "createdAt" deixa de refletir a
-- ordem real de insercao/encadeamento, e ORDER BY "createdAt" (usado
-- tanto pra achar o ultimo elo quanto pra verificar a cadeia) passa a
-- discordar da ordem real em que os hashes foram calculados.
--
-- Fix: troca para "clock_timestamp()" (le o horario real NO INSTANTE em
-- que e chamada, nao o congelado da transacao) e move a leitura pra
-- DENTRO do BEGIN, DEPOIS do lock advisory -- com o lock garantindo
-- exclusao mutua, clock_timestamp() lido nesse ponto fica monotonicamente
-- crescente na MESMA ordem em que os locks sao concedidos, que e a ordem
-- real de encadeamento.
--
-- CREATE OR REPLACE (nao editar 20261209120000/121000/130000/140000 ja
-- aplicadas).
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
  v_created_at timestamp(3);
  v_hash_atual text;
  v_linha "LogAuditoria";
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('log_auditoria'));

  -- SO depois do lock: clock_timestamp(), nao now() (ver comentario acima).
  v_created_at := clock_timestamp()::timestamp(3);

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
