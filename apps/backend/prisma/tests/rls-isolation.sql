-- Teste de isolamento de RLS multi-ator (OE2).
--
-- Roda inteiramente dentro de UMA transacao com ROLLBACK no final -- nao deixa
-- nenhum dado de teste no banco. Assume a migration
-- 20260925152119_enable_rls_comprador_lote_pedidolote_avaliacao e as
-- migrations de roles (app_backend/app_service/app_auth/app_definer) ja
-- aplicadas.
--
-- Uso:
--   docker exec -i tcc_postgres psql -U postgres -d tcc_db -v ON_ERROR_STOP=1 \
--     < apps/backend/prisma/tests/rls-isolation.sql
--
-- Mecanismo de relatorio: cada caso grava um resultado em
-- "resultados_teste" (tabela temporaria) via pg_temp.registrar(), em vez
-- de so RAISE NOTICE -- isso deixa o script rodar TODOS os casos numa
-- execucao so (nao aborta no primeiro problema) e, no final, um DO faz
-- RAISE EXCEPTION se existir qualquer linha FAIL -- combinado com
-- `-v ON_ERROR_STOP=1`, isso faz o psql sair com codigo != 0 sempre que
-- houver falha, sem precisar de grep externo no output.
--
-- Testes de app_backend conectado DE VERDADE (nao SET ROLE a partir de
-- postgres) ficam em rls-app-backend.sql, arquivo separado -- SET ROLE
-- verifica membership contra session_user, e postgres (superuser) sempre
-- passa esse check independente de membership real, entao esse arquivo
-- usa uma conexao de verdade pra exercitar o enforcement de membership.
--
-- Casos cobertos:
--   1. Comprador A ve so as proprias linhas em Comprador/PedidoLote; Avaliacao
--      e publica desde 04/12/2026 (F3) -- ve a de qualquer comprador.
--   2. Sem app.comprador_id, Comprador/PedidoLote ficam fail-closed; Avaliacao
--      continua visivel (publica, nao depende de identidade).
--   3. GRANT por coluna em PedidoLote (costShare bloqueado, UPDATE bloqueado).
--   4. fn_breakdown_lote: fail-closed, restrito a participante, anonimiza
--      demais participantes, resistente a ataque de tabela temporaria.
--   5. GRANT por coluna em Avaliacao (sentimentScore bloqueado).
--   6. has_table_privilege(app_comprador, SELECT) = false nas 5 tabelas protegidas.
--   7. CHECK papel<->perfil de Usuario -- todos os ramos.
--   8. LogAuditoria: UPDATE, DELETE e TRUNCATE bloqueados.
--   9. app_service preenche costShare em PedidoLote.
--  10. app_service NAO consegue UPDATE/DELETE em LogAuditoria (so INSERT).
--  11. app_definer: dono de fn_breakdown_lote (catalogo) + funcao funciona via app_comprador.
--  12. app_auth: le Usuario, NAO le PedidoLote nem Pagamento.
--  19. trg_pedidolote_requer_lote_aberto (E4 4.5): adesao so em lote
--      ABERTO, rejeitada em qualquer outro estado; fn_breakdown_lote
--      calcula cost_share proporcional e a soma bate com Lote.totalCost.
--  20. Pagamento/Repasse (E4 4.6): FORCE RLS nao quebrou o GRANT antigo
--      de app_service; app_comprador sem GRANT direto em Pagamento (so
--      via fn_pagamento_comprador, fail-closed); app_fornecedor isolado
--      por fornecedorId em Repasse; app_admin ve tudo.
--  21. Job de casamento (E5): app_service le Produto.categoria e
--      Fornecedor.reputationScore; trigger fn_lote_sensivel_requer_documentacao
--      rejeita lote SENSIVEL CANDIDATO sem documentacaoSimulada; INSERT
--      ... RETURNING em DocumentoSimulado funciona (achado real: Prisma
--      sempre faz RETURNING, exige GRANT SELECT alem de INSERT); app_service
--      marca IntencaoCompra como CASADA; DocumentoSimulado isolado de
--      app_comprador, visivel a app_admin.
--  24. fn_registrar_auditoria (E6): so app_service/app_auth tem EXECUTE
--      (app_fornecedor/app_comprador bloqueados); hashAnterior gravado bate
--      com o hashAtual da ultima linha ANTES da chamada; hashAtual gravado
--      bate com sha256(hashAnterior||entidade||entidadeId||acao||dadosDepois||createdAt);
--      app_admin le LogAuditoria direto (GRANT SELECT); app_service NAO
--      tem SELECT direto na tabela (so a funcao, SECURITY DEFINER, le por
--      dentro com privilegio de app_definer).
--  25. IntencaoCompra.loteId (E7, SSE): app_service grava (mesmo padrao
--      de "status"); app_comprador/app_fornecedor continuam sem UPDATE
--      nenhum em IntencaoCompra (coluna nova nao abriu brecha).
--  26. Tela admin (PARTE 3, frontend): app_admin ganha SELECT em
--      Fornecedor e HubLogistico (precisava mostrar nome na lista de
--      lotes) -- confirma que o GRANT/policy novos funcionam.

BEGIN;

CREATE TEMP TABLE resultados_teste (
  id SERIAL PRIMARY KEY,
  caso text NOT NULL,
  status text NOT NULL,
  detalhe text
);

-- SECURITY DEFINER de proposito: os casos chamam registrar() depois de
-- SET LOCAL ROLE pra app_comprador/app_service/app_auth, que nao tem (e
-- nao deveria ter) GRANT na tabela temporaria -- so quem criou a tabela
-- (postgres, dono da funcao) tem. Sem isso, o PROPRIO mecanismo de
-- relatorio do teste falha com "permission denied", nao o teste em si.
CREATE OR REPLACE FUNCTION pg_temp.registrar(p_caso text, p_ok boolean, p_detalhe text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO resultados_teste (caso, status, detalhe)
  VALUES (p_caso, CASE WHEN p_ok THEN 'PASS' ELSE 'FAIL' END, p_detalhe);
END;
$$;

-- --- Fixtures, inseridas como postgres (superuser bypassa RLS) -------------

INSERT INTO "Comprador" (id, name, document, email, "createdAt") VALUES
  ('test_comprador_a', 'Comprador A (teste RLS)', 'RLS-TEST-DOC-A', 'rls-test-a@example.com', now()),
  ('test_comprador_b', 'Comprador B (teste RLS)', 'RLS-TEST-DOC-B', 'rls-test-b@example.com', now()),
  ('test_comprador_c', 'Comprador C -- nao participa de nenhum lote (teste RLS)', 'RLS-TEST-DOC-C', 'rls-test-c@example.com', now());

INSERT INTO "Fornecedor" (id, name, document, "createdAt") VALUES
  ('test_fornecedor_1', 'Fornecedor Teste RLS', 'RLS-TEST-DOC-F', now());

INSERT INTO "Fornecedor" (id, name, document, "createdAt") VALUES
  ('test_fornecedor_2', 'Fornecedor Teste RLS 2 (errado de proposito)', 'RLS-TEST-DOC-F2', now());

INSERT INTO "Produto" (id, name, "precoPorUnidade", "unidadeComercial", "pesoPorUnidadeKg", "volumePorUnidadeM3", "fornecedorId", "createdAt") VALUES
  ('test_produto_1', 'Produto Teste RLS', 10.0, 'saco 50kg', 50, 0.04, 'test_fornecedor_1', now()),
  -- Produto proprio do fornecedor 2 -- caso 14 (isolamento fornecedor A vs B).
  ('test_produto_2', 'Produto Teste RLS (fornecedor 2)', 20.0, 'saco 50kg', 50, 0.04, 'test_fornecedor_2', now());

INSERT INTO "HubLogistico" (id, name, city, "fixedDispatchCost", "variableCostPerM3", "capacityM3") VALUES
  ('test_hub_1', 'Hub Teste RLS', 'Manaus - AM', 1800, 95, 40),
  -- Hub extra so pro caso 14c -- evita colidir com o indice unico parcial
  -- de test_disp_fornecedor_2 (produtoId=test_produto_2, hubId=test_hub_1),
  -- isolando a causa da rejeicao: so a politica RLS, nao o unique.
  ('test_hub_2', 'Hub Teste RLS 2', 'Belem - PA', 1500, 80, 30);

INSERT INTO "DisponibilidadeFornecedor" (id, "produtoId", "fornecedorId", "hubId", "quantidadeMinima", "quantidadeMaxima", "prazoMaximoEsperaDias", "createdAt") VALUES
  ('test_disp_fornecedor_2', 'test_produto_2', 'test_fornecedor_2', 'test_hub_1', 1, 10, 5, now());

INSERT INTO "Lote" (id, "produtoId", "fornecedorId", "hubId", status, "totalQuantidade", "createdAt") VALUES
  ('test_lote_1', 'test_produto_1', 'test_fornecedor_1', 'test_hub_1', 'ABERTO', 0, now()),
  ('test_lote_2', 'test_produto_1', 'test_fornecedor_1', 'test_hub_1', 'ABERTO', 0, now()),
  -- Fixtures da Avaliacao verificada (E4, migration 20261112140512): o
  -- trigger fn_avaliacao_requer_entregue agora roda em QUALQUER insert em
  -- Avaliacao, inclusive os de postgres abaixo -- triggers nao sao
  -- bypassados por superuser/BYPASSRLS (so RLS e). Cada Avaliacao desta
  -- secao precisa de um PedidoLote elegivel (lote ENTREGUE) PROPRIO -- um
  -- lote distinto por fixture, nao o mesmo reaproveitado, porque
  -- PedidoLote tem @@unique([loteId, compradorId]) (um comprador so tem
  -- UM pedido por lote).
  ('test_lote_entregue_a', 'test_produto_1', 'test_fornecedor_1', 'test_hub_1', 'ENTREGUE', 1, now()),
  ('test_lote_entregue_b', 'test_produto_1', 'test_fornecedor_1', 'test_hub_1', 'ENTREGUE', 1, now()),
  ('test_lote_entregue_c', 'test_produto_1', 'test_fornecedor_1', 'test_hub_1', 'ENTREGUE', 1, now()),
  ('test_lote_entregue_d', 'test_produto_1', 'test_fornecedor_1', 'test_hub_1', 'ENTREGUE', 1, now()),
  ('test_lote_entregue_e', 'test_produto_1', 'test_fornecedor_1', 'test_hub_1', 'ENTREGUE', 1, now());

INSERT INTO "PedidoLote" (id, "loteId", "compradorId", "quantidade", "costShare") VALUES
  ('test_pedido_a', 'test_lote_1', 'test_comprador_a', 5.0, 123.45),
  ('test_pedido_b', 'test_lote_1', 'test_comprador_b', 7.0, 234.56);

-- trg_pedidolote_requer_lote_aberto (E4 passo 4.5) exige lote ABERTO no
-- momento do INSERT -- os lotes abaixo ja nascem ENTREGUE (fixture pula
-- direto pro estado terminal, sem passar pela adesao real em ABERTO).
-- Desabilitado so pra este bloco, mesmo espirito de INSERT direto com
-- status=ENTREGUE ja bypassar fn_lote_valida_transicao (que so guarda
-- UPDATE, nunca INSERT).
ALTER TABLE "PedidoLote" DISABLE TRIGGER trg_pedidolote_requer_lote_aberto;
INSERT INTO "PedidoLote" (id, "loteId", "compradorId", "quantidade", "costShare") VALUES
  ('test_pedido_entregue_a', 'test_lote_entregue_a', 'test_comprador_a', 1.0, 10.0),
  ('test_pedido_entregue_b', 'test_lote_entregue_b', 'test_comprador_b', 1.0, 10.0),
  ('test_pedido_entregue_c', 'test_lote_entregue_c', 'test_comprador_a', 1.0, 10.0),
  ('test_pedido_entregue_d', 'test_lote_entregue_d', 'test_comprador_a', 1.0, 10.0),
  ('test_pedido_entregue_e', 'test_lote_entregue_e', 'test_comprador_a', 1.0, 10.0);
ALTER TABLE "PedidoLote" ENABLE TRIGGER trg_pedidolote_requer_lote_aberto;

INSERT INTO "Avaliacao" (id, "fornecedorId", "compradorId", "pedidoLoteId", rating, "createdAt") VALUES
  ('test_avaliacao_a', 'test_fornecedor_1', 'test_comprador_a', 'test_pedido_entregue_a', 5, now()),
  ('test_avaliacao_b', 'test_fornecedor_1', 'test_comprador_b', 'test_pedido_entregue_b', 2, now());

-- Fixtures do caso 17 (IntencaoCompra, E4 passo 4.3).
INSERT INTO "IntencaoCompra" (id, "compradorId", "produtoId", "hubId", quantidade, "vigenciaFim") VALUES
  ('test_intencao_a', 'test_comprador_a', 'test_produto_1', 'test_hub_1', 10, now() + interval '7 days'),
  ('test_intencao_b', 'test_comprador_b', 'test_produto_1', 'test_hub_1', 5, now() + interval '7 days');

-- --- Caso 1: sessao do Comprador A ------------------------------------------

SET LOCAL ROLE app_comprador;
SET LOCAL app.comprador_id = 'test_comprador_a';

DO $$
DECLARE
  cnt_comprador  int;
  cnt_pedido     int;
  cnt_avaliacao  int;
  ve_pedido_b    boolean;
  ve_avaliacao_b boolean;
BEGIN
  SELECT count(*) INTO cnt_comprador FROM "Comprador" WHERE id IN ('test_comprador_a', 'test_comprador_b');
  SELECT count(*) INTO cnt_pedido    FROM "PedidoLote" WHERE id IN ('test_pedido_a', 'test_pedido_b');
  SELECT count(*) INTO cnt_avaliacao FROM "Avaliacao"  WHERE id IN ('test_avaliacao_a', 'test_avaliacao_b');
  SELECT EXISTS(SELECT 1 FROM "PedidoLote" WHERE id = 'test_pedido_b')    INTO ve_pedido_b;
  SELECT EXISTS(SELECT 1 FROM "Avaliacao"  WHERE id = 'test_avaliacao_b') INTO ve_avaliacao_b;

  -- Avaliacao: atualizado em 04/12/2026 (migration 20261204120000,
  -- politica avaliacao_select_publico) -- "historico de avaliacoes
  -- publicas" (F3, roadmap) exige que QUALQUER comprador veja a Avaliacao
  -- de QUALQUER outro, nao so a propria. Antes desta migration o caso
  -- esperava cnt_avaliacao=1 e NOT ve_avaliacao_b (so a propria) -- agora
  -- e o oposto de proposito, politicas permissivas se somam em OR com
  -- avaliacao_own (que continua existindo, so deixou de ser a UNICA).
  -- Comprador/PedidoLote continuam privados (sem policy nova nessas
  -- tabelas) -- so Avaliacao mudou.
  PERFORM pg_temp.registrar(
    'caso 1: Comprador A ve as proprias linhas (Comprador/PedidoLote privados; Avaliacao publica desde 04/12/2026)',
    cnt_comprador = 1 AND cnt_pedido = 1 AND cnt_avaliacao = 2 AND NOT ve_pedido_b AND ve_avaliacao_b,
    format('Comprador=%s PedidoLote=%s Avaliacao=%s ve_pedido_b=%s ve_avaliacao_b=%s',
      cnt_comprador, cnt_pedido, cnt_avaliacao, ve_pedido_b, ve_avaliacao_b)
  );
END
$$;

RESET ROLE;
RESET app.comprador_id;

-- --- Caso 2: sessao sem identidade (app.comprador_id nao setado) -----------

SET LOCAL ROLE app_comprador;

DO $$
DECLARE
  cnt_comprador int;
  cnt_pedido    int;
  cnt_avaliacao int;
BEGIN
  SELECT count(*) INTO cnt_comprador FROM "Comprador" WHERE id IN ('test_comprador_a', 'test_comprador_b');
  SELECT count(*) INTO cnt_pedido    FROM "PedidoLote" WHERE id IN ('test_pedido_a', 'test_pedido_b');
  SELECT count(*) INTO cnt_avaliacao FROM "Avaliacao"  WHERE id IN ('test_avaliacao_a', 'test_avaliacao_b');

  -- Avaliacao: atualizado em 04/12/2026 (mesma razao do caso 1) --
  -- avaliacao_select_publico nao exige app.comprador_id (USING(true) sem
  -- condicao nenhuma) -- GET /avaliacoes publico (sem guard) tambem roda
  -- como app_comprador sem identidade, e precisa continuar vendo. So
  -- Comprador/PedidoLote continuam fail-closed sem identidade.
  PERFORM pg_temp.registrar(
    'caso 2: sem app.comprador_id, fail-closed em Comprador/PedidoLote (Avaliacao publica nao depende de identidade)',
    cnt_comprador = 0 AND cnt_pedido = 0 AND cnt_avaliacao = 2,
    format('Comprador=%s PedidoLote=%s Avaliacao=%s', cnt_comprador, cnt_pedido, cnt_avaliacao)
  );
END
$$;

RESET ROLE;

-- --- Caso 3: GRANT por coluna em PedidoLote (E1, design-backend.md 4.4) ----

SET LOCAL ROLE app_comprador;
SET LOCAL app.comprador_id = 'test_comprador_a';

DO $$
DECLARE
  falhou_como_esperado boolean := false;
BEGIN
  BEGIN
    INSERT INTO "PedidoLote" (id, "loteId", "compradorId", "quantidade", "costShare")
    VALUES ('test_pedido_coluna_bloqueado', 'test_lote_2', 'test_comprador_a', 3.0, 999.99);
  EXCEPTION WHEN insufficient_privilege THEN
    falhou_como_esperado := true;
  END;
  PERFORM pg_temp.registrar('caso 3a: app_comprador NAO insere costShare', falhou_como_esperado);
END
$$;

DO $$
BEGIN
  INSERT INTO "PedidoLote" (id, "loteId", "compradorId", "quantidade")
  VALUES ('test_pedido_coluna_ok', 'test_lote_2', 'test_comprador_a', 3.0);
  PERFORM pg_temp.registrar('caso 3b: app_comprador insere sem costShare', true);
END
$$;

DO $$
DECLARE
  falhou_como_esperado boolean := false;
BEGIN
  BEGIN
    UPDATE "PedidoLote" SET "quantidade" = 999 WHERE id = 'test_pedido_coluna_ok';
  EXCEPTION WHEN insufficient_privilege THEN
    falhou_como_esperado := true;
  END;
  PERFORM pg_temp.registrar('caso 3c: app_comprador NAO faz UPDATE em PedidoLote', falhou_como_esperado);
END
$$;

RESET ROLE;
RESET app.comprador_id;

-- --- Caso 4: fn_breakdown_lote (E1, revisado no PR #1; cost_share agora
-- calculado ao vivo a partir de Lote.totalCost desde o passo 4.5 -- nao
-- mais o valor armazenado em PedidoLote.costShare, ver migration
-- 20261126150000) -------------------------------------------------------
-- test_pedido_a (quantidade=5) + test_pedido_b (quantidade=7) = 12;
-- totalCost=120 -> cost_share_a=50, cost_share_b=70.
UPDATE "Lote" SET "totalCost" = 120 WHERE id = 'test_lote_1';

SET LOCAL ROLE app_comprador;
DO $$
DECLARE
  total int;
BEGIN
  SELECT count(*) INTO total FROM fn_breakdown_lote('test_lote_1');
  PERFORM pg_temp.registrar('caso 4a: breakdown sem identidade -> 0 linhas', total = 0, format('retornou %s', total));
END
$$;
RESET ROLE;

SET LOCAL ROLE app_comprador;
SET LOCAL app.comprador_id = 'test_comprador_c';
DO $$
DECLARE
  total int;
BEGIN
  SELECT count(*) INTO total FROM fn_breakdown_lote('test_lote_1');
  PERFORM pg_temp.registrar('caso 4b: breakdown de nao-participante -> 0 linhas', total = 0, format('retornou %s', total));
END
$$;
RESET ROLE;
RESET app.comprador_id;

SET LOCAL ROLE app_comprador;
SET LOCAL app.comprador_id = 'test_comprador_a';
DO $$
DECLARE
  linha          record;
  minha_linha_ok boolean := false;
  vazou_id_de_b  boolean := false;
  total_linhas   int := 0;
BEGIN
  FOR linha IN SELECT * FROM fn_breakdown_lote('test_lote_1') LOOP
    total_linhas := total_linhas + 1;
    IF linha.comprador_id = 'test_comprador_a'
       AND linha.quantidade = 5.0 AND linha.cost_share = 50 THEN
      minha_linha_ok := true;
    END IF;
    IF linha.comprador_id = 'test_comprador_b' THEN
      vazou_id_de_b := true;
    END IF;
  END LOOP;

  PERFORM pg_temp.registrar(
    'caso 4c: breakdown de participante -- propria identificada, B anonimizado',
    minha_linha_ok AND NOT vazou_id_de_b AND total_linhas = 2,
    format('minha_linha_ok=%s vazou_id_de_b=%s total_linhas=%s', minha_linha_ok, vazou_id_de_b, total_linhas)
  );
END
$$;
RESET ROLE;
RESET app.comprador_id;

SET LOCAL ROLE app_comprador;
SET LOCAL app.comprador_id = 'test_comprador_a';
DO $$
DECLARE
  consegue_criar_temp boolean := true;
  linha                record;
  vazou_fake           boolean := false;
  minha_linha_ok       boolean := false;
  total_linhas         int := 0;
BEGIN
  BEGIN
    CREATE TEMP TABLE "PedidoLote" (
      id text, "loteId" text, "compradorId" text, "quantidade" float8, "costShare" float8
    );
    INSERT INTO "PedidoLote" VALUES ('fake', 'test_lote_1', 'ATACANTE', 9999, 9999);
  EXCEPTION WHEN insufficient_privilege THEN
    consegue_criar_temp := false;
  END;

  IF NOT consegue_criar_temp THEN
    PERFORM pg_temp.registrar('caso 4d: ataque de tabela temporaria', true,
      'app_comprador nao tem privilegio de criar tabela temp -- ataque nem chega a ser possivel');
  ELSE
    FOR linha IN SELECT * FROM fn_breakdown_lote('test_lote_1') LOOP
      total_linhas := total_linhas + 1;
      IF linha.comprador_id = 'ATACANTE' OR linha.quantidade = 9999 THEN
        vazou_fake := true;
      END IF;
      IF linha.comprador_id = 'test_comprador_a' AND linha.quantidade = 5.0 THEN
        minha_linha_ok := true;
      END IF;
    END LOOP;

    DROP TABLE pg_temp."PedidoLote";

    PERFORM pg_temp.registrar(
      'caso 4d: funcao resiste a ataque de tabela temporaria "PedidoLote"',
      NOT vazou_fake AND minha_linha_ok AND total_linhas = 2,
      format('vazou_fake=%s minha_linha_ok=%s total_linhas=%s', vazou_fake, minha_linha_ok, total_linhas)
    );
  END IF;
END
$$;
RESET ROLE;
RESET app.comprador_id;

-- --- Caso 5: GRANT por coluna em Avaliacao (E1) ----------------------------

SET LOCAL ROLE app_comprador;
SET LOCAL app.comprador_id = 'test_comprador_a';

DO $$
DECLARE
  bloqueado boolean := false;
BEGIN
  BEGIN
    INSERT INTO "Avaliacao" (id, "fornecedorId", "compradorId", "pedidoLoteId", rating, "sentimentScore")
    VALUES ('test_avaliacao_sentimento', 'test_fornecedor_1', 'test_comprador_a', 'test_pedido_entregue_c', 4, 0.9);
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 5a: app_comprador NAO insere sentimentScore', bloqueado);
END
$$;

DO $$
DECLARE
  ok boolean := true;
BEGIN
  BEGIN
    INSERT INTO "Avaliacao" (id, "fornecedorId", "compradorId", "pedidoLoteId", rating, comment)
    VALUES ('test_avaliacao_sem_sentimento', 'test_fornecedor_1', 'test_comprador_a', 'test_pedido_entregue_d', 4, 'Chegou no prazo.');
  EXCEPTION WHEN insufficient_privilege THEN
    ok := false;
  END;
  PERFORM pg_temp.registrar('caso 5b: app_comprador insere Avaliacao sem sentimentScore', ok);
END
$$;

RESET ROLE;
RESET app.comprador_id;

-- --- Caso 6: has_table_privilege = false nas 5 tabelas sem GRANT (E1) ------

DO $$
DECLARE
  t text;
  tabelas text[] := ARRAY['Usuario', 'SessaoRefreshToken', 'LogAuditoria', 'Pagamento', 'Repasse'];
  pode boolean;
BEGIN
  FOREACH t IN ARRAY tabelas LOOP
    EXECUTE format('SELECT has_table_privilege(%L, %L, %L)', 'app_comprador', format('public.%I', t), 'SELECT') INTO pode;
    PERFORM pg_temp.registrar(format('caso 6 (%s): app_comprador sem SELECT', t), NOT pode);
  END LOOP;
END
$$;

-- --- Caso 7: CHECK papel<->perfil de Usuario (E1) --------------------------
-- Roda como postgres (CHECK constraint vale pra qualquer role, inclusive
-- superuser/owner -- nao e RLS, e uma restricao de integridade normal).

-- PL/pgSQL nao permite funcao/procedure aninhada dentro de um DO block --
-- a funcao auxiliar precisa ser top-level. Ela e DDL transacional, entao
-- some no ROLLBACK final igual aos dados de teste.
CREATE OR REPLACE FUNCTION pg_temp.fn_teste_usuario_check(
  p_desc text, p_id text, p_role text, p_comprador text, p_fornecedor text, p_deveria_aceitar boolean
) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  falhou boolean := false;
BEGIN
  BEGIN
    EXECUTE format(
      'INSERT INTO "Usuario" (id, email, "passwordHash", role, "compradorId", "fornecedorId") VALUES (%L, %L, %L, %L, %L, %L)',
      p_id, p_id || '@rls-test.example.com', 'hash', p_role, p_comprador, p_fornecedor
    );
  EXCEPTION WHEN check_violation THEN
    falhou := true;
  END;

  PERFORM pg_temp.registrar(
    format('caso 7 (%s)', p_desc),
    falhou = (NOT p_deveria_aceitar),
    CASE WHEN p_deveria_aceitar THEN
      CASE WHEN falhou THEN 'esperava aceitar, rejeitou' ELSE 'aceito como esperado' END
    ELSE
      CASE WHEN falhou THEN 'rejeitado pelo CHECK como esperado' ELSE 'esperava rejeitar, aceitou' END
    END
  );
END;
$$;

SELECT pg_temp.fn_teste_usuario_check('COMPRADOR valido', 'test_u_comprador_ok', 'COMPRADOR', 'test_comprador_a', NULL, true);
SELECT pg_temp.fn_teste_usuario_check('COMPRADOR sem compradorId', 'test_u_comprador_sem_perfil', 'COMPRADOR', NULL, NULL, false);
SELECT pg_temp.fn_teste_usuario_check('COMPRADOR com os dois perfis', 'test_u_comprador_dois_perfis', 'COMPRADOR', 'test_comprador_b', 'test_fornecedor_1', false);
SELECT pg_temp.fn_teste_usuario_check('FORNECEDOR valido', 'test_u_fornecedor_ok', 'FORNECEDOR', NULL, 'test_fornecedor_1', true);
SELECT pg_temp.fn_teste_usuario_check('FORNECEDOR sem fornecedorId', 'test_u_fornecedor_sem_perfil', 'FORNECEDOR', NULL, NULL, false);
SELECT pg_temp.fn_teste_usuario_check('ADMIN valido (sem perfil)', 'test_u_admin_ok', 'ADMIN', NULL, NULL, true);
SELECT pg_temp.fn_teste_usuario_check('ADMIN com compradorId', 'test_u_admin_com_comprador', 'ADMIN', 'test_comprador_b', NULL, false);

-- --- Caso 8: LogAuditoria -- UPDATE, DELETE e TRUNCATE bloqueados (E1) -----

INSERT INTO "LogAuditoria" (id, entidade, "entidadeId", acao, "dadosDepois", "hashAnterior", "hashAtual")
VALUES ('test_log_1', 'Teste', 't1', 'CRIAR', '{}', 'genesis', 'hash-teste-1');

DO $$
DECLARE
  bloqueado boolean;
BEGIN
  bloqueado := false;
  BEGIN
    UPDATE "LogAuditoria" SET acao = 'ALTERADO' WHERE id = 'test_log_1';
  EXCEPTION WHEN OTHERS THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 8a: UPDATE em LogAuditoria bloqueado', bloqueado);

  bloqueado := false;
  BEGIN
    DELETE FROM "LogAuditoria" WHERE id = 'test_log_1';
  EXCEPTION WHEN OTHERS THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 8b: DELETE em LogAuditoria bloqueado', bloqueado);

  bloqueado := false;
  BEGIN
    TRUNCATE "LogAuditoria";
  EXCEPTION WHEN OTHERS THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 8c: TRUNCATE em LogAuditoria bloqueado', bloqueado);
END
$$;

-- --- Caso 9-10: app_service (Parte 5/6, design-backend.md 12.1.1) ----------

SET LOCAL ROLE app_service;

DO $$
DECLARE
  novo_valor float8;
BEGIN
  UPDATE "PedidoLote" SET "costShare" = 555.55 WHERE id = 'test_pedido_a';
  SELECT "costShare" INTO novo_valor FROM "PedidoLote" WHERE id = 'test_pedido_a';
  PERFORM pg_temp.registrar('caso 9: app_service preenche costShare em PedidoLote', novo_valor = 555.55,
    format('costShare ficou %s (esperado 555.55)', novo_valor));
END
$$;

DO $$
DECLARE
  bloqueado boolean;
BEGIN
  bloqueado := false;
  BEGIN
    UPDATE "LogAuditoria" SET acao = 'ALTERADO' WHERE id = 'test_log_1';
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 10a: app_service NAO faz UPDATE em LogAuditoria', bloqueado);

  bloqueado := false;
  BEGIN
    DELETE FROM "LogAuditoria" WHERE id = 'test_log_1';
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 10b: app_service NAO faz DELETE em LogAuditoria', bloqueado);
END
$$;

RESET ROLE;

-- --- Caso 11: app_definer (Parte 5/6) ---------------------------------------

DO $$
DECLARE
  dono          text;
  pode_login    boolean;
  pode_bypass   boolean;
  membro_backend boolean;
BEGIN
  SELECT proowner::regrole::text INTO dono FROM pg_proc WHERE proname = 'fn_breakdown_lote';
  SELECT rolcanlogin, rolbypassrls INTO pode_login, pode_bypass FROM pg_roles WHERE rolname = 'app_definer';
  SELECT pg_has_role('app_backend', 'app_definer', 'MEMBER') INTO membro_backend;

  PERFORM pg_temp.registrar(
    'caso 11a: catalogo -- app_definer dono de fn_breakdown_lote, NOLOGIN, sem BYPASSRLS, sem membership de app_backend',
    dono = 'app_definer' AND NOT pode_login AND NOT pode_bypass AND NOT membro_backend,
    format('dono=%s rolcanlogin=%s rolbypassrls=%s app_backend_e_membro=%s', dono, pode_login, pode_bypass, membro_backend)
  );
END
$$;

SET LOCAL ROLE app_comprador;
SET LOCAL app.comprador_id = 'test_comprador_a';
DO $$
DECLARE
  total int;
  v_volume double precision;
BEGIN
  SELECT count(*) INTO total FROM fn_breakdown_lote('test_lote_1');
  PERFORM pg_temp.registrar('caso 11b: fn_breakdown_lote funciona via app_comprador (dono agora e app_definer)', total = 2,
    format('retornou %s linhas (esperado 2)', total));

  -- caso 11c (23/11/2026, correcao de unidades): volume_m3 = quantidade x
  -- produto.volumePorUnidadeM3 -- test_pedido_a tem quantidade=5.0,
  -- test_produto_1 tem volumePorUnidadeM3=0.04 -> esperado 0.2.
  SELECT volume_m3 INTO v_volume FROM fn_breakdown_lote('test_lote_1')
    WHERE comprador_id = 'test_comprador_a';
  PERFORM pg_temp.registrar('caso 11c: fn_breakdown_lote calcula volume_m3 (quantidade x volumePorUnidadeM3)',
    v_volume = 0.2, format('volume_m3=%s (esperado 0.2)', v_volume));
END
$$;
RESET ROLE;
RESET app.comprador_id;

-- --- Caso 12: app_auth (Parte 5/6) ------------------------------------------

SET LOCAL ROLE app_auth;

DO $$
DECLARE
  cnt int;
BEGIN
  SELECT count(*) INTO cnt FROM "Usuario" WHERE id = 'test_u_comprador_ok';
  PERFORM pg_temp.registrar('caso 12a: app_auth le Usuario', cnt = 1, format('viu %s linha(s)', cnt));
END
$$;

DO $$
DECLARE
  bloqueado boolean := false;
BEGIN
  BEGIN
    PERFORM 1 FROM "PedidoLote" LIMIT 1;
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 12b: app_auth NAO le PedidoLote', bloqueado);
END
$$;

DO $$
DECLARE
  bloqueado boolean := false;
BEGIN
  BEGIN
    PERFORM 1 FROM "Pagamento" LIMIT 1;
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 12c: app_auth NAO le Pagamento', bloqueado);
END
$$;

RESET ROLE;

-- --- Caso 13: Avaliacao verificada -- fn_avaliacao_requer_entregue (E4) ----
-- Fixtures como postgres: lotes CANCELADO com cada motivo, pra testar qual
-- libera avaliacao (so FORNECEDOR_NAO_DESPACHOU) e qual nao.

INSERT INTO "Lote" (id, "produtoId", "fornecedorId", "hubId", status, "totalQuantidade", "motivoCancelamento", "createdAt") VALUES
  ('test_lote_cancel_nd', 'test_produto_1', 'test_fornecedor_1', 'test_hub_1', 'CANCELADO', 0, 'FORNECEDOR_NAO_DESPACHOU', now()),
  ('test_lote_cancel_recusou', 'test_produto_1', 'test_fornecedor_1', 'test_hub_1', 'CANCELADO', 0, 'FORNECEDOR_RECUSOU', now()),
  ('test_lote_cancel_exp', 'test_produto_1', 'test_fornecedor_1', 'test_hub_1', 'CANCELADO', 0, 'EXPIRACAO_SEM_CONFIRMACAO', now());

-- Mesmo motivo do bloco de test_pedido_entregue_* acima: estes lotes ja
-- nascem CANCELADO, nunca passaram por ABERTO de verdade.
ALTER TABLE "PedidoLote" DISABLE TRIGGER trg_pedidolote_requer_lote_aberto;
INSERT INTO "PedidoLote" (id, "loteId", "compradorId", "quantidade") VALUES
  ('test_pedido_cancel_nd', 'test_lote_cancel_nd', 'test_comprador_a', 1.0),
  ('test_pedido_cancel_recusou', 'test_lote_cancel_recusou', 'test_comprador_a', 1.0),
  ('test_pedido_cancel_exp', 'test_lote_cancel_exp', 'test_comprador_a', 1.0);
ALTER TABLE "PedidoLote" ENABLE TRIGGER trg_pedidolote_requer_lote_aberto;

SET LOCAL ROLE app_comprador;
SET LOCAL app.comprador_id = 'test_comprador_a';

DO $$
DECLARE
  bloqueado boolean;
BEGIN
  -- 13a: lote ainda ABERTO (nunca foi ENTREGUE) -- recusa.
  bloqueado := false;
  BEGIN
    INSERT INTO "Avaliacao" (id, "fornecedorId", "compradorId", "pedidoLoteId", rating)
    VALUES ('test_avaliacao_13a', 'test_fornecedor_1', 'test_comprador_a', 'test_pedido_a', 5);
  EXCEPTION WHEN OTHERS THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 13a: avaliacao antes da entrega (lote ABERTO) recusada', bloqueado);

  -- 13b: pedidoLoteId e de test_comprador_a, mas quem assina a avaliacao e
  -- test_comprador_b -- recusa (compradorId nao bate com o dono do pedido).
  bloqueado := false;
  BEGIN
    INSERT INTO "Avaliacao" (id, "fornecedorId", "compradorId", "pedidoLoteId", rating)
    VALUES ('test_avaliacao_13b', 'test_fornecedor_1', 'test_comprador_b', 'test_pedido_entregue_a', 5);
  EXCEPTION WHEN OTHERS THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 13b: avaliacao com pedidoLoteId de outro comprador recusada', bloqueado);

  -- 13c: fornecedorId nao e o dono do produto do lote -- recusa.
  bloqueado := false;
  BEGIN
    INSERT INTO "Avaliacao" (id, "fornecedorId", "compradorId", "pedidoLoteId", rating)
    VALUES ('test_avaliacao_13c', 'test_fornecedor_2', 'test_comprador_a', 'test_pedido_entregue_a', 5);
  EXCEPTION WHEN OTHERS THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 13c: avaliacao com fornecedorId errado recusada', bloqueado);

  -- 13d: ataque de tabela temporaria -- shadow de PedidoLote/Lote/Produto
  -- afirmando que test_pedido_a (na VERDADE ligado a test_lote_1, ABERTO)
  -- pertence a um lote ENTREGUE. Se o trigger nao qualificasse os nomes
  -- (public."PedidoLote" etc.) e nao tivesse search_path explicito, isso
  -- enganaria a checagem -- mesma defesa de fn_breakdown_lote (migration
  -- 20261029183122).
  CREATE TEMP TABLE "PedidoLote" (id text, "loteId" text, "compradorId" text, "quantidade" float8);
  INSERT INTO pg_temp."PedidoLote" (id, "loteId", "compradorId", "quantidade")
    VALUES ('test_pedido_a', 'fake_lote_entregue', 'test_comprador_a', 5);

  CREATE TEMP TABLE "Lote" (id text, status text, "motivoCancelamento" text, "produtoId" text);
  INSERT INTO pg_temp."Lote" (id, status, "produtoId") VALUES ('fake_lote_entregue', 'ENTREGUE', 'test_produto_1');

  CREATE TEMP TABLE "Produto" (id text, "fornecedorId" text);
  INSERT INTO pg_temp."Produto" (id, "fornecedorId") VALUES ('test_produto_1', 'test_fornecedor_1');

  bloqueado := false;
  BEGIN
    INSERT INTO "Avaliacao" (id, "fornecedorId", "compradorId", "pedidoLoteId", rating)
    VALUES ('test_avaliacao_13d', 'test_fornecedor_1', 'test_comprador_a', 'test_pedido_a', 5);
  EXCEPTION WHEN OTHERS THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 13d: tabela temporaria falsa nao engana o trigger', bloqueado,
    'test_pedido_a e de test_lote_1 (ABERTO) de verdade -- shadow afirmava ENTREGUE');

  DROP TABLE pg_temp."PedidoLote";
  DROP TABLE pg_temp."Lote";
  DROP TABLE pg_temp."Produto";

  -- 13e: tudo certo (lote ENTREGUE, comprador e fornecedor corretos) -- aceita.
  bloqueado := false;
  BEGIN
    INSERT INTO "Avaliacao" (id, "fornecedorId", "compradorId", "pedidoLoteId", rating)
    VALUES ('test_avaliacao_13e', 'test_fornecedor_1', 'test_comprador_a', 'test_pedido_entregue_e', 5);
  EXCEPTION WHEN OTHERS THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 13e: avaliacao valida (lote ENTREGUE) aceita', NOT bloqueado);

  -- 13f: mesmo pedidoLoteId de 13e, segunda vez -- recusa (unique).
  bloqueado := false;
  BEGIN
    INSERT INTO "Avaliacao" (id, "fornecedorId", "compradorId", "pedidoLoteId", rating)
    VALUES ('test_avaliacao_13f', 'test_fornecedor_1', 'test_comprador_a', 'test_pedido_entregue_e', 1);
  EXCEPTION WHEN OTHERS THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 13f: avaliacao duplicada (mesmo pedidoLoteId) recusada', bloqueado);

  -- 13g: lote CANCELADO por FORNECEDOR_NAO_DESPACHOU -- aceita (unico
  -- motivo de cancelamento que libera avaliacao).
  bloqueado := false;
  BEGIN
    INSERT INTO "Avaliacao" (id, "fornecedorId", "compradorId", "pedidoLoteId", rating)
    VALUES ('test_avaliacao_13g', 'test_fornecedor_1', 'test_comprador_a', 'test_pedido_cancel_nd', 1);
  EXCEPTION WHEN OTHERS THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 13g: cancelado por FORNECEDOR_NAO_DESPACHOU aceita', NOT bloqueado);

  -- 13h: lote CANCELADO por FORNECEDOR_RECUSOU -- recusa (recusar e
  -- direito legitimo do fornecedor, nao libera avaliacao).
  bloqueado := false;
  BEGIN
    INSERT INTO "Avaliacao" (id, "fornecedorId", "compradorId", "pedidoLoteId", rating)
    VALUES ('test_avaliacao_13h', 'test_fornecedor_1', 'test_comprador_a', 'test_pedido_cancel_recusou', 1);
  EXCEPTION WHEN OTHERS THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 13h: cancelado por FORNECEDOR_RECUSOU recusada', bloqueado);

  -- 13i: lote CANCELADO por EXPIRACAO_SEM_CONFIRMACAO -- recusa (demora
  -- entra no OE4 via "tempo medio de resposta", nao por avaliacao textual).
  bloqueado := false;
  BEGIN
    INSERT INTO "Avaliacao" (id, "fornecedorId", "compradorId", "pedidoLoteId", rating)
    VALUES ('test_avaliacao_13i', 'test_fornecedor_1', 'test_comprador_a', 'test_pedido_cancel_exp', 1);
  EXCEPTION WHEN OTHERS THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 13i: cancelado por EXPIRACAO_SEM_CONFIRMACAO recusada', bloqueado);
END
$$;

RESET app.comprador_id;
RESET ROLE;

-- --- Caso 14: isolamento fornecedor A vs B (app_fornecedor) -----------------
-- Espelha o caso 1 (comprador A vs B), agora pra Produto/
-- DisponibilidadeFornecedor via app_fornecedor/app.fornecedor_id.
-- rls-app-backend.sql ja prova NOINHERIT (fail-closed sem SET ROLE) e que
-- o bloqueio some depois do SET ROLE -- mas nao prova isolamento ENTRE
-- dois fornecedores, que e o que falta aqui.

SET LOCAL ROLE app_fornecedor;
SET LOCAL app.fornecedor_id = 'test_fornecedor_1';

DO $$
DECLARE
  ve_disp_f2    boolean;
  linhas_afetadas int;
  bloqueado     boolean := false;
BEGIN
  -- 14a: SELECT nao traz a disponibilidade do fornecedor 2.
  SELECT EXISTS(SELECT 1 FROM "DisponibilidadeFornecedor" WHERE id = 'test_disp_fornecedor_2')
    INTO ve_disp_f2;
  PERFORM pg_temp.registrar('caso 14a: fornecedor 1 NAO ve a disponibilidade do fornecedor 2', NOT ve_disp_f2);

  -- 14b: UPDATE por id na linha do fornecedor 2 afeta 0 linhas -- RLS
  -- esconde a linha (nao da erro, design-backend.md 2.4), nao bloqueia
  -- por privilegio (o GRANT UPDATE existe pra app_fornecedor em geral).
  UPDATE "DisponibilidadeFornecedor" SET "prazoMaximoEsperaDias" = 999
    WHERE id = 'test_disp_fornecedor_2';
  GET DIAGNOSTICS linhas_afetadas = ROW_COUNT;
  PERFORM pg_temp.registrar('caso 14b: UPDATE na linha do fornecedor 2 afeta 0 linhas (RLS esconde)',
    linhas_afetadas = 0, format('linhas afetadas=%s', linhas_afetadas));

  -- 14c: INSERT tentando usar fornecedorId do fornecedor 2 (sessao e do
  -- fornecedor 1) -- rejeitado pelo WITH CHECK de disponibilidade_own.
  -- produtoId/hubId=test_produto_2/test_hub_2 e uma combinacao NOVA (nao
  -- colide com o indice unico parcial), pra isolar a causa da rejeicao
  -- na RLS, nao no unique.
  BEGIN
    INSERT INTO "DisponibilidadeFornecedor"
      (id, "produtoId", "fornecedorId", "hubId", "quantidadeMinima", "quantidadeMaxima", "prazoMaximoEsperaDias")
    VALUES ('test_disp_forjada', 'test_produto_2', 'test_fornecedor_2', 'test_hub_2', 1, 10, 5);
  EXCEPTION WHEN insufficient_privilege OR OTHERS THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 14c: INSERT com fornecedorId de outro fornecedor rejeitado (WITH CHECK)', bloqueado);
END
$$;

RESET app.fornecedor_id;
RESET ROLE;

-- --- Caso 15: limites exatos de privilegio do app_admin (23/11/2026) -------
-- app_admin nao tem identidade por linha (USING(true) nas duas politicas
-- -- ve/transiciona qualquer Lote), mas o GRANT por coluna em Lote e a
-- ausencia TOTAL de GRANT de escrita em PedidoLote sao os limites reais.

SET LOCAL ROLE app_admin;

DO $$
DECLARE
  cnt int;
  bloqueado boolean;
BEGIN
  -- 15a: SELECT em Lote funciona (USING(true), sem identidade propria).
  SELECT count(*) INTO cnt FROM "Lote" WHERE id = 'test_lote_1';
  PERFORM pg_temp.registrar('caso 15a: app_admin SELECT em Lote funciona', cnt = 1);

  -- 15b: UPDATE nas colunas concedidas (status, motivoCancelamento) funciona.
  UPDATE "Lote" SET status = 'CANCELADO', "motivoCancelamento" = 'ADMIN_OVERRIDE'
    WHERE id = 'test_lote_1';
  SELECT count(*) INTO cnt FROM "Lote"
    WHERE id = 'test_lote_1' AND status = 'CANCELADO' AND "motivoCancelamento" = 'ADMIN_OVERRIDE';
  PERFORM pg_temp.registrar('caso 15b: app_admin UPDATE status/motivoCancelamento em Lote funciona', cnt = 1);

  -- 15c: UPDATE numa coluna NAO concedida (totalCost) falha -- GRANT UPDATE
  -- de Lote pra app_admin e so ("status", "motivoCancelamento").
  bloqueado := false;
  BEGIN
    UPDATE "Lote" SET "totalCost" = 999.99 WHERE id = 'test_lote_1';
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 15c: app_admin UPDATE em totalCost (coluna nao concedida) bloqueado', bloqueado);

  -- 15d: SELECT em PedidoLote funciona.
  SELECT count(*) INTO cnt FROM "PedidoLote" WHERE id = 'test_pedido_a';
  PERFORM pg_temp.registrar('caso 15d: app_admin SELECT em PedidoLote funciona', cnt = 1);

  -- 15e: UPDATE em PedidoLote falha -- nenhum GRANT de escrita concedido.
  bloqueado := false;
  BEGIN
    UPDATE "PedidoLote" SET quantidade = 999 WHERE id = 'test_pedido_a';
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 15e: app_admin UPDATE em PedidoLote bloqueado (sem GRANT de escrita)', bloqueado);
END
$$;

RESET ROLE;

-- --- Caso 16: RLS em HubLogistico (23/11/2026, proposta 3/3) ---------------
-- Catalogo publico pros tres roles de negocio; qualquer outro role
-- (app_auth, que nunca precisou ler HubLogistico) fica de fora por FORCE
-- RLS + ausencia de GRANT/politica -- fail-closed, nao fail-open.

DO $$
DECLARE
  cnt int;
BEGIN
  SET LOCAL ROLE app_comprador;
  SELECT count(*) INTO cnt FROM "HubLogistico" WHERE id = 'test_hub_1';
  PERFORM pg_temp.registrar('caso 16a: app_comprador le HubLogistico', cnt = 1);
  RESET ROLE;

  SET LOCAL ROLE app_fornecedor;
  SELECT count(*) INTO cnt FROM "HubLogistico" WHERE id = 'test_hub_1';
  PERFORM pg_temp.registrar('caso 16b: app_fornecedor le HubLogistico', cnt = 1);
  RESET ROLE;

  SET LOCAL ROLE app_service;
  SELECT count(*) INTO cnt FROM "HubLogistico" WHERE id = 'test_hub_1';
  PERFORM pg_temp.registrar('caso 16c: app_service le HubLogistico', cnt = 1);
  RESET ROLE;
END
$$;

DO $$
DECLARE
  bloqueado boolean := false;
BEGIN
  SET LOCAL ROLE app_auth;
  BEGIN
    PERFORM 1 FROM "HubLogistico" LIMIT 1;
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 16d: app_auth NAO le HubLogistico (sem GRANT, nunca precisou)', bloqueado);
  RESET ROLE;
END
$$;

-- --- Caso 17: IntencaoCompra (E4 passo 4.3) ---------------------------------
-- Mesmo padrao do caso 1 (comprador A vs B) + app_service le todas
-- (preparado pro job de casamento da E5, ainda nao implementado).

DO $$
DECLARE
  cnt_a int;
  ve_b  boolean;
  cnt_service int;
BEGIN
  SET LOCAL ROLE app_comprador;
  SET LOCAL app.comprador_id = 'test_comprador_a';

  SELECT count(*) INTO cnt_a FROM "IntencaoCompra" WHERE id = 'test_intencao_a';
  SELECT EXISTS(SELECT 1 FROM "IntencaoCompra" WHERE id = 'test_intencao_b') INTO ve_b;
  PERFORM pg_temp.registrar('caso 17a: comprador A ve a propria intencao e NAO a de B',
    cnt_a = 1 AND NOT ve_b, format('cnt_a=%s ve_b=%s', cnt_a, ve_b));

  RESET app.comprador_id;
  RESET ROLE;

  SET LOCAL ROLE app_service;
  SELECT count(*) INTO cnt_service FROM "IntencaoCompra" WHERE id IN ('test_intencao_a', 'test_intencao_b');
  PERFORM pg_temp.registrar('caso 17b: app_service le as intencoes de ambos os compradores',
    cnt_service = 2, format('cnt_service=%s', cnt_service));
  RESET ROLE;
END
$$;

DO $$
DECLARE
  bloqueado boolean := false;
BEGIN
  -- 17c: comprador A nao consegue INSERIR uma intencao em nome de B
  -- (WITH CHECK de intencaocompra_own_insert).
  SET LOCAL ROLE app_comprador;
  SET LOCAL app.comprador_id = 'test_comprador_a';
  BEGIN
    INSERT INTO "IntencaoCompra" (id, "compradorId", "produtoId", "hubId", quantidade, "vigenciaFim")
    VALUES ('test_intencao_forjada', 'test_comprador_b', 'test_produto_1', 'test_hub_1', 1, now() + interval '7 days');
  EXCEPTION WHEN insufficient_privilege OR OTHERS THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 17c: comprador A nao insere intencao em nome de B (WITH CHECK)', bloqueado);
  RESET app.comprador_id;
  RESET ROLE;
END
$$;

-- --- Caso 18: Lote CANDIDATO -- confirmacao/recusa do fornecedor (E4 4.4) ---
-- Fixtures como postgres: um lote CANDIDATO por fornecedor (1 e 2), pra
-- testar isolamento + confirmar/recusar + o trigger de transicao.

INSERT INTO "Lote" (id, "produtoId", "fornecedorId", "hubId", status, "totalQuantidade", "createdAt") VALUES
  ('test_lote_candidato_f1', 'test_produto_1', 'test_fornecedor_1', 'test_hub_1', 'CANDIDATO', 0, now()),
  ('test_lote_candidato_f2', 'test_produto_2', 'test_fornecedor_2', 'test_hub_1', 'CANDIDATO', 0, now());

DO $$
DECLARE
  cnt int;
  ve_f2 boolean;
BEGIN
  SET LOCAL ROLE app_fornecedor;
  SET LOCAL app.fornecedor_id = 'test_fornecedor_1';

  SELECT count(*) INTO cnt FROM "Lote" WHERE id = 'test_lote_candidato_f1';
  SELECT EXISTS(SELECT 1 FROM "Lote" WHERE id = 'test_lote_candidato_f2') INTO ve_f2;
  PERFORM pg_temp.registrar('caso 18a: fornecedor 1 ve o proprio lote CANDIDATO e NAO o do fornecedor 2',
    cnt = 1 AND NOT ve_f2, format('cnt=%s ve_f2=%s', cnt, ve_f2));

  -- 18b: confirmar (CANDIDATO -> ABERTO) no proprio lote funciona.
  UPDATE "Lote" SET status = 'ABERTO' WHERE id = 'test_lote_candidato_f1';
  SELECT count(*) INTO cnt FROM "Lote" WHERE id = 'test_lote_candidato_f1' AND status = 'ABERTO';
  PERFORM pg_temp.registrar('caso 18b: fornecedor 1 confirma o proprio lote (CANDIDATO -> ABERTO)', cnt = 1);

  RESET app.fornecedor_id;
  RESET ROLE;
END
$$;

DO $$
DECLARE
  linhas_afetadas int;
  bloqueado boolean := false;
BEGIN
  SET LOCAL ROLE app_fornecedor;
  SET LOCAL app.fornecedor_id = 'test_fornecedor_1';

  -- 18c: fornecedor 1 tenta recusar o lote do fornecedor 2 -- RLS esconde
  -- a linha, UPDATE afeta 0 linhas (nao erro).
  UPDATE "Lote" SET status = 'CANCELADO', "motivoCancelamento" = 'FORNECEDOR_RECUSOU'
    WHERE id = 'test_lote_candidato_f2';
  GET DIAGNOSTICS linhas_afetadas = ROW_COUNT;
  PERFORM pg_temp.registrar('caso 18c: fornecedor 1 NAO consegue recusar lote do fornecedor 2 (RLS, 0 linhas)',
    linhas_afetadas = 0, format('linhas afetadas=%s', linhas_afetadas));

  -- 18d: trigger rejeita transicao invalida -- lote ja esta ABERTO
  -- (confirmado em 18b); ABERTO -> ENTREGUE direto nunca foi permitido
  -- (FECHADO/DESPACHADO/ENTREGUE ainda nao tem via de chegar la nesta
  -- etapa). GRANT/RLS deixam passar (mesmo fornecedor, coluna certa) --
  -- quem rejeita aqui e o trigger fn_lote_valida_transicao.
  BEGIN
    UPDATE "Lote" SET status = 'ENTREGUE' WHERE id = 'test_lote_candidato_f1';
  EXCEPTION WHEN OTHERS THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 18d: trigger rejeita transicao invalida (ABERTO -> ENTREGUE direto)', bloqueado);

  RESET app.fornecedor_id;
  RESET ROLE;
END
$$;

DO $$
DECLARE
  cnt int;
BEGIN
  -- 18e: recusar (CANDIDATO -> CANCELADO, FORNECEDOR_RECUSOU) no proprio
  -- lote CANDIDATO do fornecedor 2 funciona.
  SET LOCAL ROLE app_fornecedor;
  SET LOCAL app.fornecedor_id = 'test_fornecedor_2';

  UPDATE "Lote" SET status = 'CANCELADO', "motivoCancelamento" = 'FORNECEDOR_RECUSOU'
    WHERE id = 'test_lote_candidato_f2';
  SELECT count(*) INTO cnt FROM "Lote"
    WHERE id = 'test_lote_candidato_f2' AND status = 'CANCELADO' AND "motivoCancelamento" = 'FORNECEDOR_RECUSOU';
  PERFORM pg_temp.registrar('caso 18e: fornecedor 2 recusa o proprio lote CANDIDATO (CANCELADO, FORNECEDOR_RECUSOU)', cnt = 1);

  RESET app.fornecedor_id;
  RESET ROLE;
END
$$;

-- --- Caso 19: adesao (PedidoLote) so em lote ABERTO + rateio (E4 4.5) ------
-- Reusa test_lote_candidato_f1 (ABERTO desde o caso 18b) e
-- test_lote_candidato_f2 (CANCELADO desde o caso 18e).

UPDATE "Lote" SET "totalCost" = 90 WHERE id = 'test_lote_candidato_f1';

DO $$
DECLARE
  falhou boolean := false;
BEGIN
  SET LOCAL ROLE app_comprador;
  SET LOCAL app.comprador_id = 'test_comprador_a';

  INSERT INTO "PedidoLote" (id, "loteId", "compradorId", "quantidade")
  VALUES ('test_pedido_adesao_a', 'test_lote_candidato_f1', 'test_comprador_a', 20.0);
  PERFORM pg_temp.registrar('caso 19a: comprador adere a lote ABERTO', true);

  BEGIN
    INSERT INTO "PedidoLote" (id, "loteId", "compradorId", "quantidade")
    VALUES ('test_pedido_adesao_bloqueado', 'test_lote_candidato_f2', 'test_comprador_a', 5.0);
  EXCEPTION WHEN OTHERS THEN
    falhou := true;
  END;
  PERFORM pg_temp.registrar('caso 19b: trigger rejeita adesao em lote que nao esta ABERTO (CANCELADO)', falhou);

  RESET app.comprador_id;
  RESET ROLE;
END
$$;

DO $$
BEGIN
  SET LOCAL ROLE app_comprador;
  SET LOCAL app.comprador_id = 'test_comprador_b';
  INSERT INTO "PedidoLote" (id, "loteId", "compradorId", "quantidade")
  VALUES ('test_pedido_adesao_b', 'test_lote_candidato_f1', 'test_comprador_b', 10.0);
  RESET app.comprador_id;
  RESET ROLE;
END
$$;

DO $$
DECLARE
  linha    record;
  minha_ok boolean := false;
  outro_ok boolean := false;
  soma     numeric := 0;
BEGIN
  SET LOCAL ROLE app_comprador;
  SET LOCAL app.comprador_id = 'test_comprador_a';

  FOR linha IN SELECT * FROM fn_breakdown_lote('test_lote_candidato_f1') LOOP
    soma := soma + linha.cost_share;
    IF linha.comprador_id = 'test_comprador_a' AND linha.cost_share = 60 THEN
      minha_ok := true;
    END IF;
    IF linha.comprador_id IS NULL AND linha.cost_share = 30 THEN
      outro_ok := true;
    END IF;
  END LOOP;

  PERFORM pg_temp.registrar(
    'caso 19c: fn_breakdown_lote calcula cost_share proporcional (60/30) e soma = totalCost',
    minha_ok AND outro_ok AND soma = 90,
    format('soma=%s', soma)
  );

  RESET app.comprador_id;
  RESET ROLE;
END
$$;

-- --- Caso 20: Pagamento/Repasse -- RLS + leitura (E4 4.6) -----------------
-- Fixtures como postgres: Pagamento de test_pedido_a/b (ja existentes,
-- test_lote_1), Repasse de test_fornecedor_1 (test_lote_1) e
-- test_fornecedor_2 (test_lote_candidato_f2, so pra isolamento).

INSERT INTO "Pagamento" (id, "pedidoLoteId", status, valor, "updatedAt") VALUES
  ('test_pagamento_a', 'test_pedido_a', 'RETIDO', 50.00, now()),
  ('test_pagamento_b', 'test_pedido_b', 'RETIDO', 70.00, now());

INSERT INTO "Repasse" (id, "loteId", "fornecedorId", "valorTotal", "createdAt") VALUES
  ('test_repasse_1', 'test_lote_1', 'test_fornecedor_1', 120.00, now()),
  ('test_repasse_2', 'test_lote_candidato_f2', 'test_fornecedor_2', 999.00, now());

DO $$
DECLARE
  cnt int;
BEGIN
  SET LOCAL ROLE app_service;
  SELECT count(*) INTO cnt FROM "Pagamento" WHERE id IN ('test_pagamento_a', 'test_pagamento_b');
  PERFORM pg_temp.registrar(
    'caso 20a: app_service ve Pagamento depois do FORCE RLS (grant antigo nao quebrou)',
    cnt = 2, format('cnt=%s', cnt)
  );
  RESET ROLE;
END
$$;

DO $$
DECLARE
  tem_grant boolean;
BEGIN
  SELECT has_table_privilege('app_comprador', '"Pagamento"', 'SELECT') INTO tem_grant;
  PERFORM pg_temp.registrar(
    'caso 20b: app_comprador sem GRANT direto em Pagamento (acesso so via fn_pagamento_comprador)',
    NOT tem_grant
  );
END
$$;

DO $$
DECLARE
  linha record;
  achou boolean := false;
BEGIN
  SET LOCAL ROLE app_comprador;
  SET LOCAL app.comprador_id = 'test_comprador_a';

  FOR linha IN SELECT * FROM fn_pagamento_comprador('test_lote_1') LOOP
    IF linha.valor = 50.00 AND linha.status = 'RETIDO' THEN
      achou := true;
    END IF;
  END LOOP;
  PERFORM pg_temp.registrar('caso 20c: fn_pagamento_comprador devolve o proprio Pagamento', achou);

  RESET app.comprador_id;
  RESET ROLE;
END
$$;

DO $$
DECLARE
  total int;
BEGIN
  SET LOCAL ROLE app_comprador;
  SET LOCAL app.comprador_id = 'test_comprador_c';

  SELECT count(*) INTO total FROM fn_pagamento_comprador('test_lote_1');
  PERFORM pg_temp.registrar(
    'caso 20d: fn_pagamento_comprador fail-closed pra quem nao participa do lote',
    total = 0, format('total=%s', total)
  );

  RESET app.comprador_id;
  RESET ROLE;
END
$$;

DO $$
DECLARE
  ve_proprio boolean;
  ve_outro   boolean;
BEGIN
  SET LOCAL ROLE app_fornecedor;
  SET LOCAL app.fornecedor_id = 'test_fornecedor_1';

  SELECT EXISTS(SELECT 1 FROM "Repasse" WHERE id = 'test_repasse_1') INTO ve_proprio;
  SELECT EXISTS(SELECT 1 FROM "Repasse" WHERE id = 'test_repasse_2') INTO ve_outro;
  PERFORM pg_temp.registrar(
    'caso 20e: app_fornecedor so ve o proprio Repasse (nao o do fornecedor 2)',
    ve_proprio AND NOT ve_outro, format('ve_proprio=%s ve_outro=%s', ve_proprio, ve_outro)
  );

  RESET app.fornecedor_id;
  RESET ROLE;
END
$$;

DO $$
DECLARE
  cnt_pagamento int;
  cnt_repasse   int;
BEGIN
  SET LOCAL ROLE app_admin;
  SELECT count(*) INTO cnt_pagamento FROM "Pagamento" WHERE id IN ('test_pagamento_a', 'test_pagamento_b');
  SELECT count(*) INTO cnt_repasse FROM "Repasse" WHERE id IN ('test_repasse_1', 'test_repasse_2');
  PERFORM pg_temp.registrar(
    'caso 20f: app_admin ve todos os Pagamento e Repasse (sem restricao)',
    cnt_pagamento = 2 AND cnt_repasse = 2,
    format('cnt_pagamento=%s cnt_repasse=%s', cnt_pagamento, cnt_repasse)
  );
  RESET ROLE;
END
$$;

-- --- Caso 21: job de casamento (E5) -- grants app_service + trigger ------
-- fn_lote_sensivel_requer_documentacao + DocumentoSimulado ----------------

INSERT INTO "Produto" (id, name, "precoPorUnidade", "unidadeComercial", "pesoPorUnidadeKg", "volumePorUnidadeM3", categoria, "fornecedorId", "createdAt") VALUES
  ('test_produto_sensivel', 'Produto Sensivel Teste RLS', 10.0, 'caixa', 1, 0.01, 'SENSIVEL', 'test_fornecedor_1', now());

DO $$
DECLARE
  cnt int;
BEGIN
  SET LOCAL ROLE app_service;

  SELECT count(*) INTO cnt FROM "Produto" WHERE id = 'test_produto_sensivel' AND categoria = 'SENSIVEL';
  PERFORM pg_temp.registrar('caso 21a: app_service le Produto.categoria', cnt = 1);

  SELECT count(*) INTO cnt FROM "Fornecedor" WHERE id = 'test_fornecedor_1';
  PERFORM pg_temp.registrar('caso 21b: app_service le Fornecedor (reputationScore)', cnt = 1);

  RESET ROLE;
END
$$;

DO $$
DECLARE
  bloqueado boolean := false;
BEGIN
  SET LOCAL ROLE app_service;
  BEGIN
    INSERT INTO "Lote" (id, "produtoId", "fornecedorId", "hubId", status, "documentacaoSimulada")
    VALUES ('test_lote_service_sensivel_sem_doc', 'test_produto_sensivel', 'test_fornecedor_1', 'test_hub_1', 'CANDIDATO', false);
  EXCEPTION WHEN OTHERS THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 21c: trigger rejeita lote SENSIVEL CANDIDATO sem documentacaoSimulada', bloqueado);
  RESET ROLE;
END
$$;

DO $$
DECLARE
  doc_id text;
BEGIN
  SET LOCAL ROLE app_service;

  INSERT INTO "Lote" (id, "produtoId", "fornecedorId", "hubId", status, "documentacaoSimulada")
  VALUES ('test_lote_service_sensivel_ok', 'test_produto_sensivel', 'test_fornecedor_1', 'test_hub_1', 'CANDIDATO', true);
  PERFORM pg_temp.registrar('caso 21d: app_service cria lote SENSIVEL CANDIDATO com documentacaoSimulada=true', true);

  -- INSERT ... RETURNING -- exatamente o que o Prisma faz (exigiu GRANT
  -- SELECT alem de INSERT, migration 20261130150000 -- achado real pelo
  -- teste e2e).
  INSERT INTO "DocumentoSimulado" (id, "loteId", conteudo)
  VALUES ('test_doc_simulado_1', 'test_lote_service_sensivel_ok', 'documento ficticio de teste')
  RETURNING id INTO doc_id;
  PERFORM pg_temp.registrar(
    'caso 21e: app_service INSERT...RETURNING em DocumentoSimulado funciona',
    doc_id = 'test_doc_simulado_1'
  );

  UPDATE "IntencaoCompra" SET status = 'CASADA' WHERE id = 'test_intencao_a';
  PERFORM pg_temp.registrar('caso 21f: app_service marca IntencaoCompra como CASADA', true);

  RESET ROLE;
END
$$;

DO $$
DECLARE
  tem_grant boolean;
BEGIN
  SELECT has_table_privilege('app_comprador', '"DocumentoSimulado"', 'SELECT') INTO tem_grant;
  PERFORM pg_temp.registrar(
    'caso 21g: app_comprador sem GRANT em DocumentoSimulado (so app_service/app_admin)',
    NOT tem_grant
  );
END
$$;

DO $$
DECLARE
  cnt int;
BEGIN
  SET LOCAL ROLE app_admin;
  SELECT count(*) INTO cnt FROM "DocumentoSimulado" WHERE id = 'test_doc_simulado_1';
  PERFORM pg_temp.registrar('caso 21h: app_admin ve DocumentoSimulado (auditoria)', cnt = 1);
  RESET ROLE;
END
$$;

-- --- Caso 22: fechamento de lote (F3) -- transicoes novas + GRANT/politica
-- de app_service em Lote.totalCost/dispatchDate; avaliacao_select_publico
-- pra quem nao tem NENHUMA avaliacao propria (migration 20261204120000) ----

INSERT INTO "Lote" (id, "produtoId", "fornecedorId", "hubId", status, "totalQuantidade", "createdAt") VALUES
  ('test_lote_fechamento', 'test_produto_1', 'test_fornecedor_1', 'test_hub_1', 'ABERTO', 10, now());

INSERT INTO "PedidoLote" (id, "loteId", "compradorId", "quantidade") VALUES
  ('test_pedido_fechamento', 'test_lote_fechamento', 'test_comprador_a', 10);

DO $$
DECLARE
  cnt int;
BEGIN
  SET LOCAL ROLE app_service;

  UPDATE "Lote" SET status = 'FECHADO', "totalCost" = 2750 WHERE id = 'test_lote_fechamento';
  SELECT count(*) INTO cnt FROM "Lote"
    WHERE id = 'test_lote_fechamento' AND status = 'FECHADO' AND "totalCost" = 2750;
  PERFORM pg_temp.registrar('caso 22a: app_service fecha o lote (ABERTO->FECHADO) e grava totalCost', cnt = 1);

  UPDATE "PedidoLote" SET "costShare" = 2750 WHERE id = 'test_pedido_fechamento';
  SELECT count(*) INTO cnt FROM "PedidoLote" WHERE id = 'test_pedido_fechamento' AND "costShare" = 2750;
  PERFORM pg_temp.registrar('caso 22b: app_service grava PedidoLote.costShare no fechamento (grant ja existia desde 29/10)', cnt = 1);

  UPDATE "Lote" SET status = 'DESPACHADO', "dispatchDate" = now() WHERE id = 'test_lote_fechamento';
  SELECT count(*) INTO cnt FROM "Lote"
    WHERE id = 'test_lote_fechamento' AND status = 'DESPACHADO' AND "dispatchDate" IS NOT NULL;
  PERFORM pg_temp.registrar('caso 22c: app_service despacha o lote (FECHADO->DESPACHADO) e grava dispatchDate', cnt = 1);

  UPDATE "Lote" SET status = 'ENTREGUE' WHERE id = 'test_lote_fechamento';
  SELECT count(*) INTO cnt FROM "Lote" WHERE id = 'test_lote_fechamento' AND status = 'ENTREGUE';
  PERFORM pg_temp.registrar('caso 22d: app_service confirma entrega (DESPACHADO->ENTREGUE)', cnt = 1);

  RESET ROLE;
END
$$;

DO $$
DECLARE
  bloqueado boolean := false;
BEGIN
  -- app_fornecedor so tem GRANT UPDATE em (status, motivoCancelamento) --
  -- totalCost/dispatchDate sao exclusivos de app_service (mesmo espirito
  -- do caso 15c, so que pra app_fornecedor em vez de app_admin).
  SET LOCAL ROLE app_fornecedor;
  SET LOCAL app.fornecedor_id = 'test_fornecedor_1';
  BEGIN
    UPDATE "Lote" SET "totalCost" = 1 WHERE id = 'test_lote_fechamento';
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 22e: app_fornecedor UPDATE em totalCost (coluna nao concedida) bloqueado', bloqueado);
  RESET ROLE;
END
$$;

DO $$
DECLARE
  bloqueado boolean := false;
BEGIN
  -- fn_lote_valida_transicao e role-agnostico -- rejeita ENTREGUE->ABERTO
  -- mesmo vindo de app_service (que tem o GRANT, mas o trigger nao deixa).
  SET LOCAL ROLE app_service;
  BEGIN
    UPDATE "Lote" SET status = 'ABERTO' WHERE id = 'test_lote_fechamento';
  EXCEPTION WHEN OTHERS THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 22f: trigger rejeita transicao invalida (ENTREGUE->ABERTO) mesmo vinda de app_service', bloqueado);
  RESET ROLE;
END
$$;

DO $$
DECLARE
  cnt int;
BEGIN
  -- test_comprador_c nao tem NENHUMA avaliacao propria (nem como autor) --
  -- antes da migration 20261204120000 isso daria cnt=0 (politica antiga
  -- so deixava ver a propria). Agora ve as duas, confirmando que a
  -- visibilidade publica nao depende de o comprador ter alguma avaliacao
  -- sua (diferente dos casos 1/2, que usam comprador_a/sem identidade).
  SET LOCAL ROLE app_comprador;
  SET LOCAL app.comprador_id = 'test_comprador_c';
  SELECT count(*) INTO cnt FROM "Avaliacao" WHERE id IN ('test_avaliacao_a', 'test_avaliacao_b');
  PERFORM pg_temp.registrar(
    'caso 22g: avaliacao_select_publico -- comprador sem nenhuma avaliacao propria ve as de outros',
    cnt = 2
  );
  RESET ROLE;
END
$$;

-- --- Caso 23: OE4 (reputacao) -- app_service grava reputationScore e
-- sentimentScore (migration 20261208100000) ---------------------------------

DO $$
DECLARE
  cnt int;
BEGIN
  SET LOCAL ROLE app_service;

  UPDATE "Fornecedor" SET "reputationScore" = 0.87 WHERE id = 'test_fornecedor_1';
  SELECT count(*) INTO cnt FROM "Fornecedor" WHERE id = 'test_fornecedor_1' AND "reputationScore" = 0.87;
  PERFORM pg_temp.registrar('caso 23a: app_service UPDATE em Fornecedor.reputationScore funciona', cnt = 1);

  UPDATE "Avaliacao" SET "sentimentScore" = 0.91 WHERE id = 'test_avaliacao_a';
  SELECT count(*) INTO cnt FROM "Avaliacao" WHERE id = 'test_avaliacao_a' AND "sentimentScore" = 0.91;
  PERFORM pg_temp.registrar('caso 23b: app_service UPDATE em Avaliacao.sentimentScore funciona', cnt = 1);

  RESET ROLE;
END
$$;

DO $$
DECLARE
  bloqueado boolean := false;
BEGIN
  -- app_comprador nao tem GRANT nenhum de UPDATE em Fornecedor
  -- (fornecedor_self_update e so pra app_fornecedor) -- defesa em
  -- profundidade: so app_service escreve reputationScore.
  SET LOCAL ROLE app_comprador;
  SET LOCAL app.comprador_id = 'test_comprador_a';
  BEGIN
    UPDATE "Fornecedor" SET "reputationScore" = 0.1 WHERE id = 'test_fornecedor_1';
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 23c: app_comprador UPDATE em Fornecedor.reputationScore bloqueado (sem GRANT)', bloqueado);
  RESET ROLE;
END
$$;

DO $$
DECLARE
  bloqueado boolean := false;
BEGIN
  -- app_comprador tem GRANT INSERT/SELECT em Avaliacao, mas sentimentScore
  -- fica de fora (so app_service escreve) -- mesma logica de
  -- costShare/PedidoLote.
  SET LOCAL ROLE app_comprador;
  SET LOCAL app.comprador_id = 'test_comprador_a';
  BEGIN
    UPDATE "Avaliacao" SET "sentimentScore" = 0.1 WHERE id = 'test_avaliacao_a';
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar('caso 23d: app_comprador UPDATE em Avaliacao.sentimentScore bloqueado (sem GRANT)', bloqueado);
  RESET ROLE;
END
$$;

DO $$
DECLARE
  bloqueado boolean := false;
  cnt int;
BEGIN
  -- Achado real corrigido na migration 20261208110000: GRANT UPDATE em
  -- Fornecedor pro proprio app_fornecedor era SEM lista de colunas (todas,
  -- incluindo reputationScore) -- so a DTO da aplicacao impedia escrever
  -- o proprio indice. Agora o GRANT so cobre "name", mesmo padrao de
  -- defesa estrutural que costShare/sentimentScore ja tinham.
  SET LOCAL ROLE app_fornecedor;
  SET LOCAL app.fornecedor_id = 'test_fornecedor_1';
  BEGIN
    UPDATE "Fornecedor" SET "reputationScore" = 0.99 WHERE id = 'test_fornecedor_1';
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  PERFORM pg_temp.registrar(
    'caso 23e: app_fornecedor UPDATE em Fornecedor.reputationScore bloqueado (coluna nao concedida, migration 20261208110000)',
    bloqueado
  );

  -- Regressao: o proprio fornecedor ainda consegue editar "name" (unico
  -- uso real de fornecedor_self_update, PATCH /fornecedores/me).
  UPDATE "Fornecedor" SET name = 'Fornecedor Teste RLS (renomeado)' WHERE id = 'test_fornecedor_1';
  SELECT count(*) INTO cnt FROM "Fornecedor" WHERE id = 'test_fornecedor_1' AND name = 'Fornecedor Teste RLS (renomeado)';
  PERFORM pg_temp.registrar('caso 23f: app_fornecedor ainda consegue UPDATE em Fornecedor.name (regressao)', cnt = 1);

  RESET ROLE;
END
$$;

-- --- Caso 24: fn_registrar_auditoria (E6, hash encadeado) ------------------

DO $$
DECLARE
  bloqueado boolean;
  hash_anterior_esperado text;
  nova_id text;
  dados_texto text;
  created_texto text;
  hash_gravado text;
  hash_anterior_gravado text;
  hash_recalculado text;
  cnt int;
BEGIN
  -- 24a/24b: so app_service/app_auth tem EXECUTE (migration 20261209120000)
  -- -- app_fornecedor/app_comprador bloqueados, mesmo sabendo entidade/acao
  -- validos (nao e um erro de dados, e privilegio).
  SET LOCAL ROLE app_fornecedor;
  bloqueado := false;
  BEGIN
    PERFORM fn_registrar_auditoria('Teste', 't-rls-24', 'CRIAR', NULL, '{}'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.registrar('caso 24a: app_fornecedor sem EXECUTE em fn_registrar_auditoria', bloqueado);

  SET LOCAL ROLE app_comprador;
  bloqueado := false;
  BEGIN
    PERFORM fn_registrar_auditoria('Teste', 't-rls-24', 'CRIAR', NULL, '{}'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.registrar('caso 24b: app_comprador sem EXECUTE em fn_registrar_auditoria', bloqueado);

  -- 24c/24d: app_service TEM EXECUTE -- o elo gravado precisa encadear com
  -- o que ja existia (hashAnterior = hashAtual da ultima linha ANTES desta
  -- chamada, capturado agora, antes de chamar) e o hashAtual gravado
  -- precisa ser recalculavel com a MESMA receita que AuditoriaService.
  -- verificarCadeia usa (leitura ::text direta, nao o valor desserializado
  -- pelo Prisma/JS).
  SELECT "hashAtual" INTO hash_anterior_esperado FROM "LogAuditoria" ORDER BY "createdAt" DESC, id DESC LIMIT 1;

  SET LOCAL ROLE app_service;
  SELECT id INTO nova_id FROM fn_registrar_auditoria('Teste', 't-rls-24', 'CRIAR', NULL, '{"x":1}'::jsonb);
  RESET ROLE;

  -- Mesmo cuidado de AuditoriaService.verificarCadeia: "createdAt"::text
  -- depende do TimeZone da SESSAO que faz o cast -- a funcao calculou o
  -- hashAtual com TimeZone='UTC' fixo (migration 20261209121000); sem
  -- fixar aqui tambem, esta sessao de teste (psql, TimeZone do SO) leria
  -- uma string de data DIFERENTE da que foi usada no calculo, e o
  -- recalculo abaixo nunca bateria -- nao seria um bug de verdade, so uma
  -- leitura inconsistente. Achado real: a PRIMEIRA execucao deste caso,
  -- sem este SET, falhou exatamente assim.
  SET LOCAL TIME ZONE 'UTC';
  SELECT "dadosDepois"::text, "createdAt"::text, "hashAnterior", "hashAtual"
    INTO dados_texto, created_texto, hash_anterior_gravado, hash_gravado
    FROM "LogAuditoria" WHERE id = nova_id;

  hash_recalculado := encode(
    sha256((hash_anterior_gravado || 'Teste' || 't-rls-24' || 'CRIAR' || dados_texto || created_texto)::bytea),
    'hex'
  );

  PERFORM pg_temp.registrar(
    'caso 24c: fn_registrar_auditoria encadeia hashAnterior = hashAtual da ultima linha',
    hash_anterior_gravado = hash_anterior_esperado
  );
  PERFORM pg_temp.registrar(
    'caso 24d: hashAtual gravado bate com sha256(hashAnterior||entidade||entidadeId||acao||dadosDepois||createdAt)',
    hash_gravado = hash_recalculado
  );

  -- 24e/24f: app_admin le LogAuditoria direto (D-E: admin ve tudo);
  -- app_service NAO tem SELECT direto na tabela -- so chega aos dados
  -- atraves da funcao SECURITY DEFINER (que le com privilegio de
  -- app_definer, nao do caller).
  SET LOCAL ROLE app_admin;
  SELECT count(*) INTO cnt FROM "LogAuditoria";
  RESET ROLE;
  PERFORM pg_temp.registrar('caso 24e: app_admin SELECT direto em LogAuditoria funciona', cnt >= 1);

  SET LOCAL ROLE app_service;
  bloqueado := false;
  BEGIN
    PERFORM count(*) FROM "LogAuditoria";
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.registrar(
    'caso 24f: app_service SEM SELECT direto em LogAuditoria (so via funcao SECURITY DEFINER)',
    bloqueado
  );
END
$$;

-- --- Caso 25: IntencaoCompra.loteId (E7, SSE) -------------------------------

DO $$
DECLARE
  bloqueado boolean;
  loteid_gravado text;
BEGIN
  -- 25a: app_service grava loteId (mesmo padrao de "status", migration
  -- 20261130130000 -- GRANT por coluna, policy de linha ja existente
  -- cobre UPDATE em geral).
  SET LOCAL ROLE app_service;
  UPDATE "IntencaoCompra" SET "loteId" = 'test_lote_1', status = 'CASADA' WHERE id = 'test_intencao_a';
  RESET ROLE;
  SELECT "loteId" INTO loteid_gravado FROM "IntencaoCompra" WHERE id = 'test_intencao_a';
  PERFORM pg_temp.registrar('caso 25a: app_service grava IntencaoCompra.loteId', loteid_gravado = 'test_lote_1');

  -- 25b/25c: app_comprador/app_fornecedor nunca tiveram GRANT UPDATE
  -- nenhum em IntencaoCompra (so SELECT/DELETE/INSERT por coluna) --
  -- confirma que a coluna nova nao abriu brecha nenhuma pra eles.
  SET LOCAL ROLE app_comprador;
  SET LOCAL app.comprador_id = 'test_comprador_a';
  bloqueado := false;
  BEGIN
    UPDATE "IntencaoCompra" SET "loteId" = 'test_lote_2' WHERE id = 'test_intencao_a';
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.registrar('caso 25b: app_comprador sem UPDATE em IntencaoCompra.loteId', bloqueado);

  SET LOCAL ROLE app_fornecedor;
  SET LOCAL app.fornecedor_id = 'test_fornecedor_1';
  bloqueado := false;
  BEGIN
    UPDATE "IntencaoCompra" SET "loteId" = 'test_lote_2' WHERE id = 'test_intencao_a';
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  RESET ROLE;
  PERFORM pg_temp.registrar('caso 25c: app_fornecedor sem UPDATE em IntencaoCompra.loteId', bloqueado);
END
$$;

-- --- Caso 26: app_admin le Fornecedor/HubLogistico (tela admin) ------------

DO $$
DECLARE
  cnt int;
BEGIN
  SET LOCAL ROLE app_admin;
  SELECT count(*) INTO cnt FROM "Fornecedor" WHERE id = 'test_fornecedor_1';
  PERFORM pg_temp.registrar('caso 26a: app_admin SELECT em Fornecedor funciona', cnt = 1);

  SELECT count(*) INTO cnt FROM "HubLogistico" WHERE id = 'test_hub_1';
  PERFORM pg_temp.registrar('caso 26b: app_admin SELECT em HubLogistico funciona', cnt = 1);
  RESET ROLE;
END
$$;

-- --- Relatorio final e verificacao ------------------------------------------

SELECT id, caso, status, detalhe FROM resultados_teste ORDER BY id;

DO $$
DECLARE
  cnt_fail int;
  lista    text;
BEGIN
  SELECT count(*), string_agg(caso, '; ') INTO cnt_fail, lista FROM resultados_teste WHERE status = 'FAIL';
  IF cnt_fail > 0 THEN
    RAISE EXCEPTION '% caso(s) FALHARAM: %', cnt_fail, lista;
  END IF;
  RAISE NOTICE 'TODOS OS % CASOS PASSARAM', (SELECT count(*) FROM resultados_teste);
END
$$;

ROLLBACK;
