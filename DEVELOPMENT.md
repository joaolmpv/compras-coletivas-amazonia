# DEVELOPMENT.md — Roteiro de Desenvolvimento
> **TCC2** — Plataforma Full-Stack de Compras Coletivas B2B para a Amazônia  
> **Prazo de código funcional:** 9 de dezembro de 2026  
> **Defesa:** Dezembro/2026

---

## STATUS ATUAL (23/11/2026)

### ✅ Concluído

| Etapa | Branch | Cobertura |
|-------|--------|-----------|
| E1 — Migrations, RLS, roles, LogAuditoria | `main`/`dev` | 46/46 casos RLS |
| E2 — Autenticação JWT + refresh + argon2id | `feature/be-e2-auth` | auth 86%, common 88% |
| E3 — Catálogo (Produto, Fornecedor, Hub, Disponibilidade) | `feature/be-e3-catalogo` | catálogo ~92% |
| E4 — Lotes, intenção, adesão, rateio, pagamento | `feature/be-e4-lotes` | lotes 93,96% |
| E5 — Job de casamento | `feature/be-e5-matching` | casamento 92,07% |
| F1 — Frontend: autenticação e catálogo | `feature/fe-f1-auth-catalogo` | build + lint limpos |
| OE1 v1–v3 — AG (NSGA-II, 30 instâncias pareadas) | `feature/oe1-v3` | experimento executado |
| OE1 v4/v4.1 — limiar adaptativo (D-A) + análise estatística | `feature/oe1-v4` | resultado honesto negativo, critério não atingido |
| F2 — Frontend: lotes e adesão (+ 2 endpoints novos de backend) | `feature/be-f2-lotes-descoberta` + `feature/fe-f2-lotes` | build + lint limpos |
| F3 — Frontend: reputação (+ fechamento de lote simulado, pré-requisito) | `feature/be-f3-fechamento-lote` + `feature/fe-f3-reputacao` | 219 unit + 100 e2e, test:rls 88/88 |
| OE4 — Reputação (sentimento local + 4 métricas + índice composto) | `feature/be-oe4-reputacao` | Pearson r=0,9428, test:rls 94/94 |
| D1 — Deploy no Supabase (+ 3 achados reais de permissão corrigidos) | `feature/d1-deploy` | test:rls 94/94 contra o Supabase |
| E6 — Auditoria (hash encadeado via SECURITY DEFINER, + 3 bugs reais corrigidos) | `feature/be-e6-auditoria` | test:rls 100/100 (local + Supabase) |
| E4 — fix: corrida aderir/fechar deixava PedidoLote sem rateio | `feature/be-e4-rateio-fix` | 50/50 execuções sem órfão |
| E7 — SSE (status de lote) + rate limiting (`@nestjs/throttler`) | `feature/be-e7-sse` | test:rls 103/103 (local), e2e com conexões HTTP reais |

### 🔄 Em andamento

Nenhuma etapa em andamento agora — os 4 OEs do TCC estão com critério avaliado (OE1 honesto-negativo; OE2/OE3/OE4 atingidos), o backend está deployado num projeto Supabase real, auditado (E6) e com SSE/rate limiting (E7). Próxima etapa: polimento visual, aguardando decisão do usuário. Prazo de código funcional: 09/12/2026 (já passou — trabalho continuou em 11/12/2026 por pedido explícito do usuário).

### E4 — O que já foi feito
**Correção em 25/11/2026**: a versão anterior deste arquivo (23/11) listava RlsInterceptor fail-closed/app_admin e RLS em HubLogistico como pendentes — já estavam commitados (`55e08dc`, `4e70485`) antes mesmo da revisão que gerou aquela versão.

- ✅ `Avaliacao` verificada: `pedidoLoteId` único, trigger `fn_avaliacao_requer_entregue`, enum `MotivoCancelamento`
- ✅ Correção FK composta `DisponibilidadeFornecedor` no schema.prisma
- ✅ `Produto`: campos `unidadeComercial`, `pesoPorUnidadeKg`, `volumePorUnidadeM3`, renomear `unitPrice → precoPorUnidade`
- ✅ `PedidoLote.volumeM3 → quantidade`
- ✅ `DisponibilidadeFornecedor`: `quantidadeMinimaM3/quantidadeMaximaM3 → quantidadeMinima/quantidadeMaxima`
- ✅ RlsInterceptor fail-closed (`@DbRoleMeta` obrigatório, sem default implícito) + checagem papel-vs-role + role `app_admin` (commit `55e08dc`)
- ✅ RLS em `HubLogistico` — catálogo público, sem escrita via API (commit `4e70485`)
- ✅ `migrate diff --exit-code = 0` confirmado após cada passo
- ✅ `npm run test:rls`: **73/73 casos passando**
- ✅ `IntencaoCompra` (commit `0149854`) — módulo `src/lotes/`, `test:rls` 55 → 58 casos
- ✅ Estado `CANDIDATO` e confirmação/recusa do fornecedor (commit `b531f77`) — `test:rls` 58 → 64 casos
- ✅ Adesão do comprador + rateio proporcional (commit `8fcedb5`) — `test:rls` 64 → 67 casos
- ✅ RLS + leitura em `Pagamento`/`Repasse`, escopo reduzido (commit `90f8bd0`) — `test:rls` 67 → 73 casos
- ✅ Checkpoint final (passo 4.7): `migrate diff --exit-code = 0`, 176 unit + 75 e2e + 73 test:rls, lint limpo, cobertura `lotes` 93,96%

**E4 encerrada.**

### E5 — O que já foi feito (branch `feature/be-e5-matching`, 28/11/2026)
**Escopo ampliado a pedido do usuário**: além do cruzamento básico `IntencaoCompra` x `DisponibilidadeFornecedor` do roadmap original, o job passou a considerar categoria do produto, documentação simulada (compras sensíveis) e capacidade do hub.

- ✅ `Produto.categoria` (enum `GERAL`/`PERECIVEL`/`SENSIVEL`/`ALTO_VALOR`, default `GERAL`) + exposto opcional no DTO de criação/atualização (commit `17101cf`)
- ✅ `Lote.documentacaoSimulada` + tabela `DocumentoSimulado` + trigger `fn_lote_sensivel_requer_documentacao` (BEFORE INSERT) — lote `SENSIVEL` só nasce `CANDIDATO` com documentação simulada gerada
- ✅ `CasamentoService.executar()`: viabilidade por `quantidadeMinima` (dobrada pra `ALTO_VALOR`); `PERECIVEL` só soma intenções dos últimos N dias; capacidade do hub (`HubLogistico.capacityM3`) limita quantos lotes cabem na mesma rodada, com desempate por reputação do fornecedor e menor desperdício
- ✅ `@Cron(EVERY_HOUR)` + `POST /admin/casamento/executar` (manual) — transação própria (`SET LOCAL ROLE app_service`), mesmo padrão de `AuthService.revogarFamiliaIndependente`
- ✅ Bug real achado pelo e2e: Prisma sempre faz `INSERT ... RETURNING`, exige `GRANT SELECT` além de `INSERT` — corrigido em migration separada (commit `3a447e0`)
- ✅ Testes: unit (193 total, `casamento` 92,07%) + e2e (82 total) + test:rls (21a-21h, 73 → 81 total)
- ✅ `migrate diff --exit-code = 0`

**Pendente (fora do escopo deste job, sem etapa definida ainda):** escrow completo (`FECHADO`/`DESPACHADO`/`ENTREGUE` em `Lote`; `Pagamento`/`Repasse` reais) — decisões de produto já resolvidas (26/11/2026), só falta agendar a implementação.

**E5 encerrada.**

### OE1 v4/v4.1 — O que já foi feito (branch `feature/oe1-v4`, 28/11–01/12/2026)
**Vive em `services/optimizer/` — nunca foi um worktree `../tcc-oe1` separado** (correção de documentação; v1/v2/v3 já estavam nesse mesmo lugar).

- ✅ Segmento adotado = `(hub, período)` — "categoria de produto" não existe no modelo de pedidos, não foi inventada sem fonte (lacuna registrada em `PARAMETROS.md`)
- ✅ **v4**: limiar como gene do AG (cromossomo expandido, penalidade de subutilização) — **pior** que v3 (-45,5%/-1,5%/-0,6%); causa identificada: gene convergiu pro limite inferior em vez de melhorar os lotes
- ✅ **v4.1** (redesenho): limiar como regra de negócio fixa por período (0,6 cheia/0,4 seca) — **pior** que v3, piorando mais em instâncias grandes (-1,2%/-13,5%/-24,7%); causa: 51–90% dos pedidos excluídos da otimização do AG
- ✅ OE1.2: IC 95%, Wilcoxon pareado, ablação (7 estratégias), sensibilidade (efeito ≤0,9%), Pareto consolidado
- ✅ Critério ≥15% vs. `greedy_volume`: **não atingido** com nenhuma variante — resultado honesto, nada ajustado (regra #9)
- Resultados completos em `services/optimizer/PARAMETROS.md` (seções v4/v4.1) e `docs/oe1-analise-v4_1.md`

### F2 — O que já foi feito (branches `feature/be-f2-lotes-descoberta` + `feature/fe-f2-lotes`, 02/12/2026)
- Lacuna encontrada antes de começar o frontend: comprador não tinha como descobrir lote `ABERTO` nem ver o próprio histórico de `PedidoLote` (só o fornecedor tinha listagem, via RLS). Resolvida com `GET /lotes-abertos` e `GET /pedidos` — **sem migration nova**: a política `lote_select_authenticated` e os GRANTs necessários já existiam desde a E1 (migration `20260925152119`), comentados exatamente pra este cenário ("precisa navegar o catálogo de lotes abertos para decidir se adere")
- Paths escolhidos fora de `/lotes/...` (`lotes-abertos`, `pedidos`) de propósito: `LotesController` (fornecedor) já registra `GET /lotes/:id`, e Nest/Express casam rota por ordem de registro dos controllers, não por especificidade — um path sob `/lotes/` colidiria com esse `:id`
- Dashboard comprador: `/intencoes`, `/lotes` (+ aderir), `/lotes/[id]` (breakdown + pagamento), `/pedidos`
- Dashboard fornecedor: `/fornecedor/disponibilidades` (+ encerrar vigência), `/fornecedor/lotes` (+ confirmar/recusar), `/fornecedor/lotes/[id]` (+ repasse)
- `exigirSessao()` novo em `lib/auth/session.ts` — protege as páginas por papel, redireciona pro `/login`
- Bug real corrigido no componente `Paginacao` do F1: construía o link só concatenando `?page=N` na `basePath`, quebrando quando a página já tinha outro filtro (`?status=ABERTO`) — ganhou uma prop `query` opcional
- 65 unit + 41 e2e passando no módulo `lotes` (backend); `tsc --noEmit` + `lint` + `next build` limpos (frontend); testado fim-a-fim manualmente via curl (fornecedor → disponibilidade → comprador → intenção → job de casamento → confirmação → adesão → breakdown/pagamento), dados de teste removidos do banco de dev ao final

### F3 — O que já foi feito (branches `feature/be-f3-fechamento-lote` + `feature/fe-f3-reputacao`, 05/12/2026)
- **Bloqueio real encontrado antes de começar o frontend**: `fn_avaliacao_requer_entregue` só permite `Avaliacao` com `Lote` `ENTREGUE` ou `CANCELADO`/`FORNECEDOR_NAO_DESPACHOU`, mas nenhuma rota levava um lote a esses estados (E5 só formava `CANDIDATO`). Resolvido com uma máquina de estados simulada (sem logística real), **aprovada explicitamente em 3 rodadas de pergunta/resposta antes de implementar**: `ABERTO→FECHADO→DESPACHADO→ENTREGUE` + `FECHADO→CANCELADO` (`FORNECEDOR_NAO_DESPACHOU`)
- No fechamento: calcula `totalCost` (`hub.fixedDispatchCost + hub.variableCostPerM3 × volume`) e `costShare` por `PedidoLote`, cria `Pagamento` (`RETIDO`) — decisão de 26/11 ("`Pagamento` nasce na adesão") ajustada para "nasce no fechamento" (valor só é conhecido aí, mais compradores podem aderir até lá)
- Na entrega: libera os `Pagamento` (`LIBERADO`) e cria o `Repasse`. Tudo roda como `app_service` numa transação própria (mesmo padrão do job de casamento), não `app_fornecedor`
- Módulo novo `src/avaliacoes/`: `POST /avaliacoes` (comprador) + `GET /avaliacoes?fornecedorId=` (público, com média simples via aggregate — **não é** o índice composto da OE4)
- **Achado real pelo e2e**: `Pagamento`/`Repasse` tinham `FORCE RLS` com só políticas de `SELECT` desde 26/11 (migration `20261126160000`) — o `GRANT INSERT`/`UPDATE` do `app_service` (desde 29/10) nunca tinha sido exercitado de verdade (o passo 4.6 só fazia leitura). Corrigido em migration separada (`20261204140000`, 4 políticas novas)
- Mudança de comportamento deliberada: `Avaliacao` passou a ser pública pra leitura (antes só o próprio comprador, via `avaliacao_own`) — quebrou as asserções dos casos 1/2 do `test:rls` (desde a E1: `cnt_avaliacao=1`/`NOT ve_avaliacao_b`/`cnt_avaliacao=0` sem identidade), atualizadas com o motivo documentado no próprio arquivo
- Frontend: `/pedidos/[id]/avaliar` (form com estrelas via radio+label, sem JS) + link condicional em `/pedidos`; `/fornecedores/[id]` (perfil público, sem login — nome, reputationScore da OE4 sempre "ainda não calculado", histórico paginado de avaliações); link de descoberta no `ProdutoCard` do catálogo (F1)
- `test:rls`: 81 → 88 casos (22a–22g); 219 unit + 100 e2e passando; `migrate diff --exit-code = 0`; testado fim-a-fim via curl (fornecedor → disponibilidade → comprador → intenção → casamento → confirmar → aderir → fechar → despachar → entregar → avaliar), dados de teste removidos do banco de dev ao final

### OE4 — O que já foi feito (branch `feature/be-oe4-reputacao`, 08/12/2026)
- API de sentimento trocada 2x por decisão do usuário: Google Cloud NL (billing pré-pago inviável) → HuggingFace Inference API (grátis) → **transformers.js local**, depois de testar de verdade contra a conta real e confirmar `402 Purchase pre-paid credits` em 3 modelos (a rota "Inference Providers" da HF não tem mais tier grátis). Mesmo modelo do enunciado, rodando via ONNX, sem rede em runtime
- 4 métricas operacionais com 2 ajustes forçados pelo schema real (sem `ACEITA`/`RECUSADA` em `IntencaoCompra`; sem `updatedAt` em `Lote`) — fórmulas exatas em `docs/oe4-parametros.md`
- Índice composto com pesos 30/20/20/15/15 (decisão do usuário, substitui a fórmula `0,4/0,6` do enunciado)
- 50 fornecedores simulados com parâmetro oculto de qualidade (`thetaF`) nunca usado em nenhum score — mesma metodologia de validação sintética do OE1
- **Resultado honesto (primeira execução, sem reajuste): Pearson r = 0,9428 — critério ≥0,6 atingido**
- Achado real de RLS: `GRANT UPDATE` em `Fornecedor` pro `app_fornecedor` sem lista de colunas (cobria `reputationScore`, só a DTO protegia) — corrigido
- `test:rls`: 88 → 94 casos; unit ≥70% nos services reais (63% agregado na pasta, por causa dos 2 scripts standalone — documentado, não escondido)

### D1 — O que já foi feito (branch `feature/d1-deploy`, 09/12/2026)
- Projeto Supabase novo (não o de testes da E1); `migrate deploy` pela porta 5432 direta (este ambiente só alcança a 6543/pooler em modo transação, que trava o `migrate deploy` — advisory locks não funcionam nesse modo)
- 2 correções manuais de privilégio antes das migrations passarem (GRANT dos roles `app_*` a `postgres`; `GRANT CREATE ON SCHEMA public TO app_definer`, revogado depois) — documentadas em `docs/deploy-supabase.md`
- **3 achados reais pós-deploy, corrigidos**: `DATABASE_URL` autenticando como `postgres` (BYPASSRLS por padrão no Supabase — quebraria o fail-closed) corrigido pra `app_backend`; `anon`/`authenticated` com GRANT automático em toda tabela (`ALTER DEFAULT PRIVILEGES` que o Supabase já configura) revogado em migration condicional; `Usuario`/`SessaoRefreshToken`/`LogAuditoria` com RLS habilitada sem política nenhuma (quebrava login) corrigido restaurando o desenho original
- `test:rls`: 94/94 contra o Supabase (mesmo número do local); smoke test real (cadastro + login + catálogo) rodado e limpo depois
- Código não usa as chaves `SUPABASE_PUBLISHABLE_KEY`/`SUPABASE_SECRET_KEY` — só `DATABASE_URL`/`DIRECT_URL` via Prisma

### E6 — O que já foi feito (branch `feature/be-e6-auditoria`, 09/12/2026)
- Resolve a pergunta em aberto desde a E1 (`design-backend.md`): hash encadeado calculado dentro de `fn_registrar_auditoria` (`SECURITY DEFINER`, dono `app_definer`) — opção B das 3 propostas, aprovada pelo usuário. `app_service`/`app_auth` só ganham `EXECUTE`, nunca `SELECT`/`INSERT` direto em `LogAuditoria`; `app_admin` ganha `SELECT` direto (D-E)
- **3 bugs reais corrigidos em sequência, cada um pego por um teste real antes de qualquer dado de produção existir**: `timestamptz::text` com offset não bate com a coluna `createdAt` (`timestamp(3)`, sem timezone); precisão de microssegundos na variável vs. `timestamp(3)` da coluna; `now()` (congelado no início da transação) dando ordem errada sob concorrência real (só apareceu rodando os e2e de verdade, workers Jest em paralelo) — trocado por `clock_timestamp()` lido depois do advisory lock. Detalhamento causal completo em `docs/e6-auditoria.md`
- `AuditoriaService.registrar(tx, ...)` chamado explicitamente em cada ponto de mutação (não via interceptor genérico do design original): `LotesService` (todas as 6 transições de `Lote`), `AdesaoService.aderir`, `CasamentoService` (criação de `Lote` `CANDIDATO`), `AuthService` (login/refresh/refresh reusado/logout) — sempre na MESMA transação da mutação de negócio
- `GET /admin/auditoria/verificar` (`app_admin`) recalcula a cadeia inteira e compara
- Verificado contra tráfego HTTP real e concorrente (e2e rodando de verdade): `verificarCadeia` devolveu `integra: true` nas 155 linhas geradas
- `test:rls`: 94 → 100 casos (24a–24f), local e Supabase

### Fix — corrida aderir/fechar no rateio (branch `feature/be-e4-rateio-fix`, 11/12/2026)
- Achado real documentado em `docs/e4-concorrencia.md`: `LotesService.fechar` lia `pedidosLote` 1x no início da própria transação, sem travar nada antes — sob `READ COMMITTED`, um `aderir()` concorrente podia passar pelo trigger (via status ainda `ABERTO`) e criar um `PedidoLote` que esse snapshot nunca via. Resultado pré-fix (4 execuções manuais): 2-3 de 8 `PedidoLote` aceitos (`201`) ficavam com `costShare` null e sem `Pagamento`, pra sempre
- Fix: `pg_advisory_xact_lock(hashtext(loteId))` como primeira linha de `aderir()` e logo após `SET LOCAL ROLE app_service` em `fechar()` — sem migration nova (função core do Postgres, `EXECUTE` é `PUBLIC` por padrão)
- Teste de regressão repetiu o cenário 50 vezes: **400/400 adesões aceitas, 50/50 fechamentos, 0 órfãos**, antes/depois documentado em `docs/e4-concorrencia.md`

### E7 — SSE + Rate limiting (branch `feature/be-e7-sse`, 11/12/2026)
- SSE (`GET /eventos/lotes/comprador`, `GET /eventos/lotes/fornecedor`): resolve a lacuna "comprador não é avisado quando o job de casamento abre um lote" — `IntencaoCompra` ganhou `loteId` (migration `20261211100000`, setado por `CasamentoService` junto com `CASADA`), usado pra notificar no momento `CANDIDATO→ABERTO`, antes de existir qualquer `PedidoLote`
- `EventosLoteService` (barramento em memória, RxJS `Subject`, singleton) filtra por identidade **no servidor**, antes de qualquer escrita no stream do cliente — isolamento comprovado com 2 conexões HTTP reais (`test/eventos-sse.e2e-spec.ts`, servidor numa porta real, não `supertest.buffer()`)
- Rate limiting (`@nestjs/throttler`): limite `'default'` global + override mais estrito (`@Throttle`) em login/cadastro/refresh — valores lidos do `.env` a cada requisição (não fixos na decoração); `test/jest.setup.ts` afrouxa os limites pro resto do e2e, `test/rate-limiting.e2e-spec.ts` reaperta de propósito e confirma o `429` real nas duas camadas
- `test:rls`: 100 → 103 casos (25a–25c); 275 unit + 103 test:rls + 105 e2e passando

**F1, E5, OE1 v4, F2, F3, OE4, D1, E6 e E7 encerrados — os 4 OEs do TCC com critério avaliado, backend deployado num Supabase real, auditado e com SSE/rate limiting.** Próxima etapa: polimento visual, ou aguardando decisão do usuário. Prazo de código funcional era 09/12/2026 — trabalho continuou em 11/12/2026 por pedido explícito.

---

## ROADMAP — SEMANA A SEMANA

### SEMANA 1: 24–29 nov
**Meta: E4 completo**

#### Passo 4.1 — RlsInterceptor fail-closed + app_admin ✅ concluído (`55e08dc`)
1. Migration SQL (`app_admin`, políticas RLS em `Lote`/`PedidoLote`)
2. TypeScript: `RlsInterceptor` lança erro se rota sem `@DbRoleMeta`
3. Testes: 5 casos novos no test:rls (não um único "caso 47" — 15a a 15e)

#### Passo 4.2 — RLS em HubLogistico ✅ concluído (`4e70485`)
1. Migration SQL: RLS habilitada, política de leitura para app_comprador/app_fornecedor/app_service — sem escrita via API
2. Testes: 4 casos novos no test:rls (16a a 16d) — total agora 55/55

#### Passo 4.3 — IntencaoCompra ✅ concluído (commit `0149854`)
1. Migration: tabela com status enum (`ATIVA`, `EXPIRADA`, `CASADA`) — "cancelar" é DELETE físico, não um 4º status
2. RLS: comprador vê/cria/cancela suas; `app_service` lê todas
3. CRUD: `POST/GET/DELETE /intencoes` (módulo `src/lotes/`)
4. Testes: unit (lotes ~87%) + e2e (10 casos) + test:rls (17a-17c, 58/58 total)

#### Passo 4.4 — Estado CANDIDATO e confirmação do fornecedor ✅ concluído (commit `b531f77`)
1. Status `CANDIDATO` no enum de `Lote` + `Lote.fornecedorId` denormalizado (FK composta, mesmo padrão de `DisponibilidadeFornecedor`)
2. Trigger `fn_lote_valida_transicao` (BEFORE UPDATE): valida as transições permitidas (confirmar, recusar, override admin) — RLS garante QUEM, o trigger garante QUAL transição
3. Endpoints: `GET /lotes`, `GET /lotes/:id`, `POST /lotes/:id/confirmar`, `POST /lotes/:id/recusar` (fornecedor dono, via RLS)
4. `LotesService` checa precondição (status = `CANDIDATO`) antes do UPDATE — achado real via e2e: re-confirmar lote já `ABERTO` é um no-op de status (`NEW=OLD`) que o trigger deixa passar sem validar
5. `fn_breakdown_lote` passou a retornar `volume_m3` (cálculo pendente desde a migration de unidades); grants de `app_definer` corrigidos (SECURITY DEFINER roda como o dono)
6. Testes: unit (148 total) + e2e (57 total) + test:rls (18a-18e, 11c, 58 → 64 total)

#### Passo 4.5 — Adesão e rateio ✅ concluído (commit `8fcedb5`)
1. `Lote.totalVolumeM3 → totalQuantidade` (Decimal, D-C) — sem uso ativo ainda (ver lacunas abaixo)
2. `PedidoLote`: adesão só em lote `ABERTO`, trigger `fn_pedidolote_requer_lote_aberto` (BEFORE INSERT)
3. `fn_breakdown_lote`: `cost_share` passa a ser calculado (`totalCost x quantidade / soma`), não mais lido de `PedidoLote.costShare` (sempre NULL)
4. `POST /lotes/:id/aderir` + `GET /lotes/:id/breakdown` (comprador) e `GET /admin/lotes/:id/breakdown` (admin, sem anonimização — primeira rota admin da app)
5. `ErrorCode`: `LOTE_JA_FECHADO`, `COMPRADOR_JA_ADERIU`
6. Testes: unit (164 total, `lotes` 93,1%) + e2e (67 total) + test:rls (19a-19c, 64 → 67 total)
7. Lacunas registradas: `totalQuantidade`/capacidade do hub e descoberta de lote `ABERTO` pelo comprador, ambas para a E5

#### Passo 4.6 — Pagamento e Repasse ✅ concluído, escopo reduzido (commit `90f8bd0`)
1. `Pagamento`/`Repasse` já existiam desde a E1 sem RLS — este passo só habilitou RLS + leitura; criação real fica para a E5 junto com `FECHADO`/`DESPACHADO`/`ENTREGUE` em `Lote` (ainda não existem)
2. **2 decisões de produto resolvidas em 26/11/2026** (desbloqueiam o escrow completo pra E5): (1) `FECHADO` é irreversível, não pode ser cancelado; (2) `Pagamento` nasce `RETIDO` na adesão (pré-pago), não no despacho
3. `Repasse` (fornecedorId direto): política `app_fornecedor` direta. `Pagamento` (sem compradorId direto): função `SECURITY DEFINER` fail-closed `fn_pagamento_comprador` (mesmo padrão de `fn_breakdown_lote`)
4. `GET /lotes/:id/pagamento` (comprador), `GET /lotes/:id/repasse` (fornecedor), `GET /admin/lotes/:id/pagamento` + `/repasse` (admin)
5. Testes: unit (176 total, `lotes` 93,96%) + e2e (75 total) + test:rls (20a-20f, 67 → 73 total)

#### Passo 4.7 — Commit + migrate diff ✅ concluído
- `migrate diff --exit-code = 0` confirmado
- 176 unit + 75 e2e + 73 test:rls passando, lint limpo
- Commit: `feat(be): E4 completo — lotes, intenção, adesão, rateio, pagamento`
- **PARAR e aguardar aprovação**

---

### SEMANA 2: 30 nov–4 dez
**Meta: OE1 v4 + E5 + F1**

#### OE1 v4 — Limiar adaptativo (branch: `feature/oe1-v4`) ✅ concluído, resultado honesto negativo (01/12/2026)

> **Regra crítica**: não ajustar parâmetros para forçar resultado. Registrar honestamente. **Seguida**: duas tentativas diferentes, ambas pioraram o resultado, nenhum parâmetro foi retocado para disfarçar isso.

1. Segmento = `(hub, período)` — "categoria de produto" não existe no modelo, não inventada sem fonte
2. **v4**: cromossomo expandido `[genes_atribuição, limiar_por_segmento]`, limiar como gene com penalidade na fitness — pior que v3 nas 3 instâncias (causa: gene converge pro limite inferior)
3. **v4.1** (redesenho): limiar como regra de negócio fixa por período (pré-filtro antes do AG) — pior que v3, piorando mais em n grande (causa: 51–90% dos pedidos excluídos da otimização)
4. 30 instâncias pareadas, `m` reusado da v3 por tamanho, NSGA-II (mesma config v3) para as duas variantes
5. Análise estatística completa (OE1.2): IC 95% (t-Student), Wilcoxon pareado, ablação (7 estratégias), sensibilidade (`GA_POPULACAO`/`GA_GERACOES_V3`/`GA_CXPB`/`GA_MUTPB`, efeito ≤0,9%), Pareto consolidado
6. Resultados em `services/optimizer/resultados/` e `docs/oe1-analise-v4_1.md`, `docs/oe1-tabela-resumo-v4*.md`
7. `PARAMETROS.md` atualizado com as seções v4/v4.1 (causa de cada resultado negativo documentada)
8. Critério ≥15% vs. `greedy_volume`: **não atingido** com nenhuma variante

#### E5 — Job de casamento (branch: `feature/be-e5-matching`) ✅ concluído (28/11/2026, escopo ampliado)
1. Serviço NestJS que cruza `IntencaoCompra` ativas × `DisponibilidadeFornecedor` vigentes
2. Cria `Lote` como `CANDIDATO` quando viável, respeitando categoria do produto e capacidade do hub
3. Executado via `@Cron(EVERY_HOUR)` ou `POST /admin/casamento/executar` (manual)
4. Testes: perfeito, parcial, sem match, por categoria, por capacidade do hub (193 unit + 82 e2e + 81 test:rls)
5. Ver detalhe completo na seção "E5 — O que já foi feito" acima

#### F1 — Frontend: auth + catálogo (branch: `feature/fe-f1-auth-catalogo`) ✅ concluído (commit `2bb600c`, 01/12/2026)
1. Next.js **16** App Router, SSR, TypeScript (não 14 — scaffold já estava na 16; Middleware→Proxy, cookies()/params/searchParams assíncronos)
2. Páginas: `/` (catálogo, não `/catalogo` — vira a home), `/login`, `/registro` (toggle comprador/fornecedor)
3. Integração API: padrão "backend for frontend" — Server Actions chamam o NestJS só no servidor, `accessToken`/`refreshToken` em cookies `httpOnly` (15min/7d); navbar lê o papel decodificando o próprio cookie, sem chamar `/auth/me`; sem refresh automático ainda (fica pro F2)
4. Componentes: `login-form`, `registro-form`, `navbar`, `produto-card`, `paginacao`
5. Testado via curl + produto real no backend e confirmado pelo usuário no navegador — 2 bugs corrigidos (formatação de preço pt-BR; mensagem de página vazia)
6. `next build` + lint + `tsc --noEmit` limpos

---

### SEMANA 3: 5–9 dez
**Meta: Frontend completo + OE4 + Deploy**

#### F2 — Frontend: lotes e adesão (branches `feature/be-f2-lotes-descoberta` + `feature/fe-f2-lotes`) ✅ concluído (02/12/2026)
1. ✅ Dashboard comprador: intenções ativas, lotes disponíveis, histórico de pedidos
2. ✅ Dashboard fornecedor: disponibilidades, lotes candidatos, repasses
3. ✅ **Breakdown de rateio visível e reproduzível** (critério OE3)
4. ✅ UI de adesão ao lote
5. ✅ 2 endpoints de backend novos (sem migration) pra resolver lacuna de descoberta do comprador — ver seção "F2 — O que já foi feito" acima

#### F3 — Frontend: reputação (branches `feature/be-f3-fechamento-lote` + `feature/fe-f3-reputacao`) ✅ concluído (05/12/2026)
1. ✅ Formulário de avaliação pós-entrega (estrelas + texto)
2. ✅ Perfil de fornecedor com índice de reputação composto (índice em si ainda não calculado, OE4; perfil já mostra o que existe)
3. ✅ Histórico de avaliações públicas
4. ✅ Pré-requisito de backend (máquina de estados de fechamento de lote) — ver seção "F3 — O que já foi feito" acima

#### OE4 — Reputação (branch: `feature/be-oe4-reputacao`) ✅ concluído (08/12/2026)
1. ✅ Análise de sentimento — trocado de Google Cloud NL (enunciado original) pra transformers.js local, ver `docs/oe4-parametros.md` seção 1
2. ✅ 4 métricas operacionais do banco (2 ajustadas pro schema real, ver seção 2 do doc)
3. ✅ Índice composto — pesos 30/20/20/15/15 (decisão do usuário, substitui a fórmula do enunciado)
4. ✅ 20+ avaliações simuladas por fornecedor (50 fornecedores, verdade oculta `thetaF`)
5. ✅ Correlação de Pearson — **r = 0,9428, critério ≥0,6 atingido**

#### D1 — Deploy Supabase (branch: `feature/d1-deploy`) ✅ concluído (09/12/2026)
1. ✅ Novo projeto Supabase (não o projeto de testes E1)
2. ✅ `.env` com variáveis (nunca no git) — `DATABASE_URL` como `app_backend`, não `postgres` (ver achado 1 em `docs/deploy-supabase.md`)
3. ✅ Migrations aplicadas (+ 2 migrations novas de correção pós-deploy)
4. ✅ Smoke test: auth + catálogo no ambiente real

#### E6 — Auditoria (branch: `feature/be-e6-auditoria`) ✅ concluído (09/12/2026)
1. ✅ Hash encadeado em `LogAuditoria`, calculado em `fn_registrar_auditoria` (`SECURITY DEFINER`), não em `app_service` diretamente
2. ✅ Endpoint de verificação de integridade (admin): `GET /admin/auditoria/verificar`
3. ✅ 3 bugs reais de timezone/precisão/concorrência corrigidos e verificados sob carga concorrente real — ver `docs/e6-auditoria.md`

#### E7 — SSE + Rate limiting (branch: `feature/be-e7-sse`) ✅ concluído (11/12/2026)
1. ✅ SSE para notificação de mudança de status do lote (comprador/fornecedor), incluindo a descoberta do `ABERTO` via intenção casada
2. ✅ Rate limiting (`@nestjs/throttler`): limite global + mais estrito em login/cadastro/refresh
3. ✅ Isolamento testado com 2 conexões HTTP reais; `429` testado de verdade nas duas camadas

---

## OE1 — HISTÓRICO DE VERSÕES

| Versão | Status | Resultado vs. greedy_volume | Nota |
|--------|--------|----------------------------|------|
| v1 | ❌ não reproduzível | — | Bug RNG DEAP |
| v2 | ❌ não reproduzível | — | Bug RNG DEAP (mesma causa) |
| v3 | ✅ reproduzível | n=10: +3,3% pior; n=50: +2,4% pior; n=200: +3,0% pior | Critério ≥15% **não atingido** vs. greedy_volume |
| v4 | ⏳ pendente | — | Limiar adaptativo (D-A) |

**Resultados v3 (referência):**

| n | kmeans_ga | ag_direto | greedy_volume | greedy_temporal | sem_consolidação |
|---|-----------|-----------|---------------|-----------------|------------------|
| 10 | 1386,77 | 1418,77 | 1433,44 | 2064,10 | 2429,44 |
| 50 | 676,67 | 1039,79 | 693,24 | 1745,38 | 2440,58 |
| 200 | 628,27 | 710,11 | 609,73 | 1688,90 | 2440,80 |

> H1 sustentada: redução de 42–74% vs. sem consolidação. Mas critério ≥15% vs. greedy_volume não atingido. A v4 (limiar adaptativo) é a tentativa científica honesta de superar isso.

---

## DECISÕES DE DESIGN

Ver pasta `docs/decisions/`:
- `D-A.md` — Limiar adaptativo
- `D-B.md` — Formação de lote por casamento
- `D-C.md` — Unidades comerciais
- `D-D.md` — Avaliação verificada
- `D-E.md` — Role app_admin

---

## CONVENÇÕES

### Branches
```
feature/be-<etapa>-<descricao>   # backend
feature/fe-<etapa>-<descricao>   # frontend
feature/oe1-<versao>             # experimentos OE1
feature/d1-<descricao>           # deploy
```

### Comandos essenciais
```bash
# Backend (apps/backend/)
npm run test:rls              # casos RLS (todos devem passar)
npm run test:cov              # cobertura por módulo
npx prisma migrate diff --exit-code  # deve retornar 0 ao fim de cada etapa

# Docker
docker compose up -d   # docker-compose.yml fica na RAIZ do repo, nao em services/

# OE1 (services/optimizer/ -- mesmo repo, nunca foi worktree separado)
cd services/optimizer && .venv/bin/python experimento_v4_1.py
```

### Regras de parada
1. Fim de cada etapa numerada → mostrar testes → aguardar aprovação
2. `migrate diff --exit-code ≠ 0` → parar imediatamente
3. Cobertura < 70% em módulo novo → parar antes de continuar
4. Decisão de schema não coberta pelas decisões D-A a D-E → perguntar antes

---

*Última atualização: 11/12/2026 — E7 (SSE + rate limiting) concluído, com isolamento e 429 testados de verdade (conexões HTTP reais). Bug real de concorrência no rateio (E4) corrigido: `pg_advisory_xact_lock` por `loteId` fecha a corrida `aderir`/`fechar` (50/50 execuções sem órfão, ver docs/e4-concorrencia.md). E6 (auditoria) e D1 (deploy no Supabase) também concluídos. Os 4 OEs do TCC têm critério avaliado. Próxima etapa: polimento visual, aguardando decisão do usuário — prazo de código funcional era 09/12/2026*
