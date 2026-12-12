# CLAUDE.md — Guia Completo para Claude Code
> **Projeto:** Plataforma Full-Stack de Compras Coletivas B2B para a Amazônia  
> **TCC2** — João de Lima Paiva, CC/UFJ, Orientador: Prof. Me. Thomaz F. S. Arnizant  
> **Defesa:** Dezembro/2026 | **Repositório:** `joaolmpv/compras-coletivas-amazonia`  
> **Prazo de entrega de código funcional:** 9 de dezembro de 2026

---

## 1. CONTEXTO DO PROJETO

Plataforma B2B para consolidação coletiva de compras de empreendedores da Amazônia Legal, com otimização de rotas de frete, banco de dados multi-ator auditável e reputação por análise de sentimento. O objetivo não é um produto em produção — é uma plataforma funcional com dados simulados e experimentos executados para defesa de TCC.

**Stack:**
- Backend: NestJS (Node 22 -- subido de 20 em 12/12/2026 porque a Vercel descontinuou Node 20, ver `render.yaml`/`package.json` "engines"), TypeScript, Prisma ORM
- Banco: PostgreSQL 16+ com RLS multi-ator
- Frontend: Next.js 16 (App Router), SSR — corrigido em 01/12/2026 (o scaffold em `apps/frontend` já estava na 16, não na 14; "Middleware" virou "Proxy" e `cookies()`/`params`/`searchParams` agora são assíncronos — ver `apps/frontend/AGENTS.md`, que exige ler `node_modules/next/dist/docs/` antes de escrever código)
- OE1 (experimento): Python 3, DEAP, scikit-learn
- Infra local: Docker Compose

---

## 2. REGRAS PERMANENTES (nunca violar)

1. **Nunca** `git push`, `git pr`, `git merge` sem pedido explícito — commits locais por padrão
2. **Nunca** `prisma migrate reset`
3. **Nunca** editar migration já aplicada — sempre nova migration
4. **Parar ao fim de cada etapa** definida neste arquivo, mostrar testes, aguardar aprovação antes de continuar
5. **Testes primeiro** — cobertura ≥70% por módulo antes de marcar etapa concluída
6. **Mostrar SQL** antes de aplicar qualquer migration (mostrar conteúdo completo do arquivo)
7. **Não assumir** — perguntar uma coisa por vez quando houver ambiguidade
8. **Não cortar escopo** por prazo — sinalizar o risco e aguardar decisão
9. **Não ajustar parâmetros** de experimento para bater critério artificialmente
10. **Nunca registrar segredo** em arquivo versionado — usar `.env` (no .gitignore)
11. **Nomes de entidade em português** no banco (conforme schema.prisma atual)
12. **Schema no Prisma; RLS/trigger/CHECK/índice parcial em SQL nas migrations.** Rodar `npx prisma migrate diff --exit-code` ao fim de cada etapa — deve retornar 0

---

## 3. ARQUITETURA DE BANCO — PAPÉIS E RLS

### Roles PostgreSQL
| Role | Tipo | Propósito |
|------|------|-----------|
| `app_backend` | NOINHERIT | Papel raiz — SET ROLE para outros |
| `app_comprador` | — | Operações de comprador |
| `app_fornecedor` | — | Operações de fornecedor |
| `app_service` | — | Jobs internos (sem comprador_id/fornecedor_id) |
| `app_definer` | — | Dono de funções SECURITY DEFINER |
| `app_auth` | — | Fluxo de autenticação (transação independente) |
| `app_admin` | NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT | Monitoramento administrativo com políticas explícitas |

### Variáveis de sessão
- `SET LOCAL app.comprador_id = '<uuid>'`
- `SET LOCAL app.fornecedor_id = '<uuid>'`

### RlsInterceptor — comportamento
- **Fail-closed**: rota sem `@DbRoleMeta` lança erro explícito — nunca assume papel padrão silencioso
- 1 transação por requisição com `SET LOCAL ROLE` + variáveis de sessão
- `@Roles()` + `RolesGuard` como dupla cobertura (camada HTTP)
- `app_service: []` com comentário "uso exclusivo de jobs internos"

### Mapeamento fixo no interceptor
```typescript
const PAPEL_PERMITIDO: Record<string, string> = {
  COMPRADOR: 'app_comprador',
  FORNECEDOR: 'app_fornecedor',
  ADMIN: 'app_admin',
};
```

---

## 4. DECISÕES DE DESIGN (imutáveis — não reinterpretar)

### D-A — Limiar adaptativo (12/11/2026)
O limiar de fechamento de lote é variável de decisão do AG por segmento (rota × região × categoria de produto), respeitando limites do fornecedor e janelas sazonais. Políticas fixas continuam como baseline de comparação.

### D-B — Formação de lote por casamento (12/11/2026)
- Comprador registra `IntencaoCompra`
- Fornecedor declara `DisponibilidadeFornecedor` (por produto × hub, 1 vigente por vez, histórico por `vigenciaFim`)
- Job de casamento (E5) cria lote como `CANDIDATO`
- Fornecedor confirma → lote passa a `ABERTO`

### D-C — Unidades comerciais (23/11/2026)
- `Produto` tem: `unidadeComercial` (texto), `pesoPorUnidadeKg` (Decimal, NOT NULL, CHECK > 0), `volumePorUnidadeM3` (Decimal, NOT NULL, CHECK > 0), `precoPorUnidade` (renomeado de `unitPrice`)
- `DisponibilidadeFornecedor`: `quantidadeMinima`/`quantidadeMaxima` (contagem em unidade comercial, renomeados de `quantidadeMinimaM3`/`quantidadeMaximaM3`)
- `PedidoLote.quantidade` (renomeado de `volumeM3`)
- **Valor em m³ sempre calculado, nunca armazenado**

### D-D — Avaliação verificada (23/11/2026)
- `Avaliacao` tem `pedidoLoteId` único (FK → `PedidoLote`)
- Trigger `fn_avaliacao_requer_entregue` (BEFORE INSERT OR UPDATE, `search_path = public, pg_temp`): avaliação só permitida com lote `ENTREGUE` ou `FORNECEDOR_NAO_DESPACHOU`
- Enum `MotivoCancelamento`: `FORNECEDOR_NAO_DESPACHOU`, `DEMANDA_INSUFICIENTE`, `EXPIRACAO_SEM_CONFIRMACAO`, `ADMIN_OVERRIDE`
- Apenas `FORNECEDOR_NAO_DESPACHOU` libera avaliação

### D-E — app_admin (23/11/2026)
- Perfil: `NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT`, com políticas explícitas (sem BYPASSRLS)
- Escopo inicial: SELECT em `Lote` e `PedidoLote`; UPDATE por coluna (`status`, `motivoCancelamento`) em `Lote`

---

## 5. ESTADO DE IMPLEMENTAÇÃO

### ✅ E1 — Migrations, RLS, roles (branch: `main` / `dev`)
- 7 entidades centrais + 5 de suporte; nomes em português
- 6 roles criados (ver seção 3)
- `fn_breakdown_lote` (SECURITY DEFINER, dono `app_definer`, fail-closed, restrita a participante do lote)
- GRANT por coluna: `PedidoLote.costShare`, `Avaliacao.sentimentScore`
- `LogAuditoria` append-only (REVOKE + trigger bloqueando UPDATE/DELETE/TRUNCATE)
- `npm run test:rls`: **46 casos passando** (na E1 — ver contagem atual na seção E4 abaixo)

### ✅ E2 — Autenticação (branch: `feature/be-e2-auth`, push de backup feito)
- `Usuario` (argon2id, papel COMPRADOR/FORNECEDOR/ADMIN) + `SessaoRefreshToken`
- JWT 15min + refresh 7d com rotação e detecção de reutilização (revoga família inteira)
- 39 unit + 11 e2e | cobertura: auth 86,76%, common 88,75%

### ✅ E3 — Catálogo (branch: `feature/be-e3-catalogo`, push de backup feito)
- CRUD `Produto`/`Fornecedor`/`HubLogistico`, DTOs Zod, paginação cursor
- Role `app_fornecedor` criado + `app.fornecedor_id` em sessão
- `DisponibilidadeFornecedor`: `@@unique` parcial `WHERE "vigenciaFim" IS NULL`, FK composta `(produtoId, fornecedorId)`
- 112 unit + 40 e2e | cobertura catálogo ~92%

### ✅ E4 — Lotes, intenção, adesão, rateio, pagamento (branch: `feature/be-e4-lotes`)
**Concluído (fechado em 26/11/2026, passo 4.7 — ver roadmap seção 7 para detalhe de cada passo):**
- ✅ `Avaliacao` verificada (pedidoLoteId único, trigger, MotivoCancelamento enum)
- ✅ Correção FK composta `DisponibilidadeFornecedor` no schema.prisma
- ✅ Campos unidades comerciais + renomeações em `Produto`, `PedidoLote`, `DisponibilidadeFornecedor`
- ✅ RlsInterceptor fail-closed (`@DbRoleMeta` obrigatório) + checagem papel-vs-role + role `app_admin` (commit `55e08dc`)
- ✅ RLS em `HubLogistico` — catálogo público, **sem escrita via API** (nenhum role de app grava nela, só leitura; commit `4e70485`)
- ✅ `migrate diff --exit-code = 0` confirmado após cada etapa acima
- ✅ `IntencaoCompra` — módulo `src/lotes/`, RLS (comprador próprias + app_service todas), "cancelar" é DELETE físico (commit `0149854`)
- ✅ Estado `CANDIDATO` em `Lote` + confirmação/recusa do fornecedor (commit `b531f77`)
- ✅ Adesão do comprador (`PedidoLote`) + rateio proporcional via `fn_breakdown_lote` (commit `8fcedb5`)
- ✅ RLS + leitura em `Pagamento`/`Repasse` — escopo reduzido, ver seção 10 (commit `90f8bd0`)
- ✅ `npm run test:rls`: **73/73 casos passando**
- ✅ Cobertura ≥70% nos novos módulos (`lotes` 93,96%)
- ✅ Checkpoint final (passo 4.7): `migrate diff --exit-code = 0`, 176 unit + 75 e2e + 73 test:rls passando

**E4 encerrada.**

### ✅ E5 — Job de casamento (branch: `feature/be-e5-matching`)
- `Produto.categoria` (enum `GERAL`/`PERECIVEL`/`SENSIVEL`/`ALTO_VALOR`, default `GERAL`, exposto opcional no DTO de criação/atualização) condiciona a regra de match
- `CasamentoService.executar()`: cruza `IntencaoCompra` ATIVA x `DisponibilidadeFornecedor` vigente (mesmo produtoId x hubId); viável quando a soma das quantidades ≥ `quantidadeMinima` (dobrada pra `ALTO_VALOR`); `PERECIVEL` só soma intenções recentes (janela configurável); `SENSIVEL` exige `documentacaoSimulada=true` + `DocumentoSimulado` gerado na mesma transação (trigger `fn_lote_sensivel_requer_documentacao`)
- **Capacidade do hub respeitada** (`HubLogistico.capacityM3`): candidatos do mesmo hub disputam o mesmo espaço — aceita em ordem de prioridade (reputação do fornecedor ≥ limiar, depois menor desperdício) enquanto couber; resolve a lacuna que estava registrada desde o passo 4.5
- Roda via `@Cron(EVERY_HOUR)` e via `POST /admin/casamento/executar` (disparo manual) — transação própria (`SET LOCAL ROLE app_service`), mesmo padrão de `AuthService.revogarFamiliaIndependente`
- `test:rls`: 73 → 81 casos (21a–21h)
- 193 unit + 82 e2e passando; cobertura `casamento` 92,07%; `migrate diff --exit-code = 0`

**Pendente na E5:** nenhum item do roadmap original ficou pendente — escopo ampliado a pedido do usuário (28/11/2026) já concluído. Escrow completo (`FECHADO`/`DESPACHADO`/`ENTREGUE`, `Pagamento`/`Repasse` reais) ficou fora do escopo deste job — implementado depois, como pré-requisito do F3 (ver seção 10 e o bloco F3 abaixo).

Próxima etapa: aguardando decisão do usuário — ver roadmap seção 7, semana 3. Os 4 OEs do TCC estão com critério avaliado (OE1 honesto-negativo; OE2/OE3/OE4 atingidos). Deploy (D1), auditoria (E6) e SSE/rate limiting (E7) concluídos.

### ✅ Polimento final pré-defesa (PARTE 3, 12/12/2026) — ver `docs/estado-final.md` seção "Atualização (12/12/2026 — PARTE 3)" pro histórico completo
- Frontend: SSE consumido via proxy no servidor (`lib/eventos-proxy.ts`) com toasts e aviso de reconexão; `loading.tsx`/`error.tsx`/`not-found.tsx` na raiz; rota ativa destacada na navbar; painel admin (`/admin`, lotes+fornecedores+verificação de auditoria); 429 tratado com mensagem clara
- `GET /admin/lotes` (lista paginada, com fornecedor+reputação) -- suporte ao painel admin
- Seed de demonstração (`apps/backend/scripts/seed-demo.ts`, `npm run seed:demo`) -- separado de OE1/OE4, idempotente, credenciais fictícias documentadas, 1 lote em cada estado, verificado fim-a-fim contra o Supabase (`integra: true`)
- **Bug real crítico corrigido**: `CasamentoService.executar` e `LotesService.fechar/despachar/entregar/marcarNaoDespachado` abriam transação PRÓPRIA mesmo chamados de dentro de uma requisição HTTP já dentro da transação do `RlsInterceptor` -- deadlock sob `DATABASE_URL` com `connection_limit=1` (achado rodando o seed contra o Supabase de verdade). Corrigido reusando a transação da requisição; `RlsInterceptor` ganhou `maxWait`/`timeout` maiores pra latência real medida do pooler (~1-2s/query). `AuthService.revogarFamiliaIndependente` tem a mesma forma mas fica como risco latente conhecido (precisa de transação independente)
- READMEs (raiz/backend/frontend) reescritos -- permitem rodar o projeto só com eles; `docker-compose.yml` da raiz corrigido pra bater com o Postgres local de fato usado (`tcc_postgres`); `.env.example` de cada app atualizado (rate limiting, SSE); `docs/roteiro-demo.md` criado
- test:rls 105/105 (local e Supabase), 278 unit + 105 e2e (local) passando
- **Pendente (resolvido na PARTE 4, ver abaixo)**: sem tela/botão pra disparar o job de casamento ou as transições fechar/despachar/entregar/marcarNaoDespachado (só via API/seed) -- documentado no roteiro de demo, não bloqueia a defesa mas limita o que é clicável ao vivo

### ✅ PARTE 4 (12/12/2026) — UI das transições restantes + conexão/robustez — ver `docs/estado-final.md` seção "PARTE 4" pro histórico completo
- Frontend: disparo do job de casamento pelo admin (`/admin`, botão "Executar agora"); fechar/despachar/marcar-não-despachado/confirmar-entrega pelo fornecedor (`/fornecedor/lotes/[id]`, `TransicoesLote`) -- resolve a pendência da PARTE 3, nenhuma rota nova no backend. Confirmar/recusar (já existiam) upgradados do padrão antigo (erro ignorado, sempre redirecionava) pro padrão `useActionState` do resto do app (erro/429 na tela, sucesso busca o lote fresco). `docs/verificacao-visual-parte4.md` criado -- checklist tela por tela pro usuário conferir visualmente (sem navegador nesta sessão)
- `GRANT USAGE ON SCHEMA public` pros roles de app finalmente versionado (migration `20261212110000_grant_schema_usage`) -- nunca esteve em nenhuma migration; um `prisma migrate diff` mal direcionado (achado na PARTE 3) tinha resetado esse grant E a tabela `_prisma_migrations` local, sem eu notar a segunda parte -- corrigido com baseline manual (`migrate resolve --applied`, sem reset)
- `connection_limit` do Supabase subido de `1` pra `5` (pedido explícito do usuário) -- resolve estruturalmente o deadlock da PARTE 3. **Achado real não resolvido**: o e2e de concorrência do rateio (8 compradores diferentes + fechamento simultâneos, 50 corridas) continua falhando contra o Supabase mesmo em `connection_limit=10`, por esgotamento do pool sob 9 requisições genuinamente simultâneas -- não reproduz localmente (50/50, 0 órfãos) e não é o cenário da demonstração (ações sequenciais), mas é uma limitação de robustez real, documentada e não escondida
- Teste novo prova que `AuthService.revogarFamiliaIndependente` não trava sob o pool configurado e sobrevive ao rollback da requisição externa -- passou sem precisar alterar o código
- test:rls 105/105 (local e Supabase), 278 unit + 106 e2e (local) passando

### ✅ Hospedagem pra defesa (13/12/2026) — ver `docs/estado-final.md` ("hospedagem real pra defesa") e `docs/deploy-render-vercel.md`
- Backend no Render (free): https://compras-coletivas-backend.onrender.com. Frontend no Vercel (hobby): https://compras-coletivas-amazonia.vercel.app. Ambos ligados ao mesmo Supabase já em uso (`connection_limit=5`). `render.yaml` versionado; Node subido de 20 pra 22 (Vercel descontinuou a 20)
- Verificado ponta-a-ponta: `seed:demo` rodado contra o Render de verdade (sem erro -- confirma o fix do deadlock da PARTE 4 em produção real, não só local), `GET /admin/auditoria/verificar` retorna `integra: true`, frontend no Vercel consome o backend real (catálogo mostra os dados do seed) e `exigirSessao()` redireciona pra `/login` sem sessão
- **Achado real**: o Supabase (reusado de sessões de teste anteriores) tinha dados residuais (`e2e-*`) que apareceriam no catálogo público -- removidos manualmente (confirmação explícita do usuário, ação destrutiva). `LogAuditoria` **recusou** ser limpa -- o próprio trigger append-only bloqueou o `postgres` superusuário, confirmando que essa proteção (E1/E6) é de verdade, não só de `REVOKE`

### ✅ E6 — Auditoria (branch: `feature/be-e6-auditoria`) — ver `docs/e6-auditoria.md` pro histórico completo
- Resolve a pergunta em aberto desde a E1 (`design-backend.md` seção 12): hash encadeado calculado por `fn_registrar_auditoria` (`SECURITY DEFINER`, dono `app_definer`) — `app_service`/`app_auth` só ganham `EXECUTE`, nunca `SELECT`/`INSERT` direto em `LogAuditoria`; `app_admin` ganha `SELECT` direto (D-E)
- `pg_advisory_xact_lock` serializa inserções concorrentes
- **3 bugs reais corrigidos em sequência, cada um pego por um teste real antes de qualquer dado de produção existir**: (1) `timestamptz::text` com offset não bate com a coluna `createdAt` (`timestamp(3)`, sem timezone — mapeamento padrão do Prisma); (2) precisão de microssegundos na variável vs. `timestamp(3)` da coluna; (3) `now()` (congelado no início da transação, lido até antes do advisory lock) dava ordem errada sob concorrência real — trocado por `clock_timestamp()` lido depois do lock. O achado 3 só apareceu rodando os e2e de verdade (workers Jest em paralelo) — ver `docs/e6-auditoria.md` seção 2
- `AuditoriaService.registrar(tx, ...)` chamado explicitamente (não via interceptor genérico — desvio deliberado do design original, ver `docs/e6-auditoria.md` seção 3) em: `LotesService` (confirmar/recusar/fechar/despachar/entregar/marcarNaoDespachado), `AdesaoService.aderir`, `CasamentoService` (criação de `Lote` `CANDIDATO`, `atorId: null`), `AuthService` (login/refresh/refresh reusado/logout) — fora do escopo: cadastro (dado cadastral, não financeiro)
- `GET /admin/auditoria/verificar` (`app_admin`): recalcula a cadeia inteira e compara, devolve `{ totalLinhas, integra, primeiraQuebraId, detalhe }`
- `test:rls`: 94 → 100 casos (24a–24f)

---

## 6. OBJETIVOS ESPECÍFICOS — CRITÉRIOS DE VERIFICAÇÃO

| OE | O que implementar | Critério de sucesso |
|----|-------------------|---------------------|
| **OE1** | K-Means + AG variante MDVRP (Python/DEAP) | Redução ≥15% frete médio vs. greedy calibrado em instâncias 10/50/200 compradores |
| **OE2** | PostgreSQL + Prisma + RLS multi-ator | Tolerância zero a inconsistência de rateio; test:rls todos passando |
| **OE3** | Next.js SSR + breakdown de rateio reproduzível | 2 de 3 usuários reproduzem sem ajuda |
| **OE4** | Google NL API + 4 métricas operacionais | Correlação de Pearson ≥0,6 |

---

## 7. ROADMAP COMPLETO — ATÉ 9 DE DEZEMBRO DE 2026

> **Convenção:** cada etapa termina com testes passando + `migrate diff --exit-code = 0` antes de continuar.

### SEMANA 1: 24–29 nov (Backend crítico)

**E4 — continuação** (branch: `feature/be-e4-lotes`)

**Passo 4.1 — RlsInterceptor fail-closed + app_admin** ✅ concluído (commit `55e08dc`)
- Migration SQL: criado `app_admin`, políticas SELECT em `Lote`/`PedidoLote`, UPDATE por coluna (`status`, `motivoCancelamento`) em `Lote`
- TS: `RlsInterceptor` lança erro se rota sem `@DbRoleMeta`; mapeamento `PAPEL_PERMITIDO` fixo
- `RolesGuard`/`@Roles()` mantidos como dupla cobertura nas rotas que já tinham

**Passo 4.2 — RLS em HubLogistico** ✅ concluído (commit `4e70485`)
- Migration SQL: RLS habilitada + política única de leitura para `app_comprador`/`app_fornecedor`/`app_service` — catálogo público, **sem escrita via API** (não "restrita a app_fornecedor" — nenhum role de aplicação grava nela)
- `test:rls` passou de 46 para 55 casos ao longo dos passos 4.1+4.2 (não há "caso 47"/"caso 48" isolados — foram 5 casos no passo 4.1 e 4 no passo 4.2, numerados 15a–15e e 16a–16d no arquivo)

**Passo 4.3 — IntencaoCompra** ✅ concluído (commit `0149854`)
- Migration: tabela `IntencaoCompra` (comprador, produto, hub, quantidade em `Produto.unidadeComercial`, `vigenciaFim`, status enum: `ATIVA`/`EXPIRADA`/`CASADA`) + grant de INSERT na coluna `status` (achado real: Prisma sempre envia colunas `@default` explicitamente, nunca delega pro DEFAULT do banco — ver `design-backend.md` 4.4)
- RLS: comprador vê/cria/cancela apenas suas; `app_service` lê todas
- CRUD comprador: `POST/GET/DELETE /intencoes` (módulo `src/lotes/`) — "cancelar" é DELETE físico, sem 4º status
- `test:rls`: 55 → 58 casos (17a–17c)

**Passo 4.4 — Estado CANDIDATO e confirmação do fornecedor** ✅ concluído (commit `b531f77`)
- `Lote.fornecedorId` denormalizado + FK composta `(produtoId,fornecedorId) -> Produto(id,fornecedorId)` (mesmo padrão de `DisponibilidadeFornecedor`)
- `StatusLote.CANDIDATO` (criado pelo job de casamento, E5) + trigger `fn_lote_valida_transicao` (BEFORE UPDATE): confirmar (`CANDIDATO→ABERTO`), recusar/override (`CANDIDATO→CANCELADO`), override admin (`ABERTO→CANCELADO`)
- RLS em `Lote` para `app_fornecedor`: SELECT/UPDATE(`status`,`motivoCancelamento`) restritos ao próprio `fornecedorId`
- Endpoints: `GET /lotes`, `GET /lotes/:id`, `POST /lotes/:id/confirmar`, `POST /lotes/:id/recusar` (módulo `src/lotes/`)
- `LotesService` checa precondição (`status === 'CANDIDATO'`) **antes** do `UPDATE` — achado real via e2e: re-confirmar um lote já `ABERTO` faz `NEW.status = OLD.status`, que cai no atalho "sem mudança de estado" do trigger e passava sem erro
- `fn_breakdown_lote` passou a retornar também `volume_m3` (cálculo que tinha ficado pendente na migration de unidades comerciais); `app_definer` ganhou `GRANT SELECT` em `Lote`/`Produto` (SECURITY DEFINER roda com privilégio do dono, não do caller)
- `ErrorCode` ganhou `TRANSICAO_INVALIDA` (409)
- `test:rls`: 58 → 64 casos (18a–18e + 11c)

**Passo 4.5 — Adesão e rateio** ✅ concluído (commit `8fcedb5`)
- `Lote.totalVolumeM3` → `totalQuantidade` (Decimal, D-C: agregado em unidade comercial, não m³ direto) — sem uso ativo ainda, ver lacunas (seção 10)
- `PedidoLote`: adesão só em lote `ABERTO`, estrutural via trigger `fn_pedidolote_requer_lote_aberto` (BEFORE INSERT) — RLS garante QUEM, o trigger garante QUAL estado
- `fn_breakdown_lote`: `cost_share` passa a ser **calculado** (`Lote.totalCost x quantidade / soma(quantidade)` no lote), não mais o valor armazenado em `PedidoLote.costShare` (sempre `NULL` hoje); null-safe quando `totalCost` ainda não foi definido
- `POST /lotes/:id/aderir` e `GET /lotes/:id/breakdown` (comprador, `AdesaoController`/`AdesaoService`) — breakdown reusa `fn_breakdown_lote` (fail-closed, própria linha identificada + demais anonimizadas)
- `GET /admin/lotes/:id/breakdown` (primeira rota admin da app) — sem anonimização (D-E: admin vê tudo), query direta via Prisma + cálculo em TS
- `ErrorCode` ganhou `LOTE_JA_FECHADO` (409) e `COMPRADOR_JA_ADERIU` (409)
- `test:rls`: 64 → 67 casos (19a–19c); caso 4c atualizado para o novo cálculo ao vivo de `cost_share`

**Passo 4.6 — Pagamento e Repasse** ✅ concluído, escopo reduzido (commit `90f8bd0`, decisão de 26/11/2026)
- Entidades `Pagamento`/`Repasse` já existiam desde a E1 sem RLS — este passo só habilitou `ENABLE`/`FORCE ROW LEVEL SECURITY` + leitura; **criação real de `Pagamento`/`Repasse` fica para a E5**, junto com os estados `FECHADO`/`DESPACHADO`/`ENTREGUE` de `Lote` (não existem ainda — ver seção 10 para as 2 decisões de produto que desbloqueiam isso)
- `Repasse`: `fornecedorId` já denormalizado → política direta `app_fornecedor`
- `Pagamento`: sem `compradorId` direto → função `SECURITY DEFINER` fail-closed `fn_pagamento_comprador` (mesmo padrão de `fn_breakdown_lote`), sem GRANT de tabela pro `app_comprador`
- `app_admin` ganhou SELECT (USING true) nas duas
- `GET /lotes/:id/pagamento` (comprador), `GET /lotes/:id/repasse` (fornecedor), `GET /admin/lotes/:id/pagamento` e `/repasse` (admin)
- `test:rls`: 67 → 73 casos (20a–20f)

**Passo 4.7 — Commit + migrate diff** ✅ concluído (commit `feat(be): E4 completo`)
- `npx prisma migrate diff --exit-code` = 0 confirmado
- 176 unit + 75 e2e + 73 test:rls passando, lint limpo, cobertura `lotes` 93,96%
- E4 encerrada — próxima etapa é OE1 v4 / E5 (semana 2 do roadmap)

---

### SEMANA 2: 30 nov–4 dez (OE1 v4 + E5 + Frontend início)

**OE1 v4** ✅ concluído (01/12/2026) — correção: vive em `services/optimizer/` (não em worktree `../tcc-oe1` — nunca existiu separado, sempre foi parte deste repositório), branch `feature/oe1-v4`

> **Resultado honesto, não ajustado**: as duas tentativas de tornar o limiar adaptativo (abaixo) **pioraram** o custo em relação à v3 — o critério ≥15% vs. `greedy_volume` continua **não atingido**. Nenhum parâmetro foi retocado para mudar essa conclusão (regra #9).

**Passo OE1.1 — Limiar adaptativo (D-A)** ✅ concluído, 2 tentativas
- "Categoria de produto" não existe no modelo de pedidos — não foi inventada sem fonte; segmento adotado = `(hub, período)` (cobre região e janela sazonal, as duas dimensões de D-A que de fato existem)
- **v4**: limiar como gene do AG (cromossomo expandido + penalidade de subutilização na fitness) — pior que v3 nas 3 instâncias (-45,5%, -1,5%, -0,6%); causa: o AG convergiu o gene para o limite inferior (0,5) em vez de formar lotes melhores
- **v4.1** (redesenho): limiar como regra de negócio fixa por período (0,6 cheia / 0,4 seca, premissa do autor) — pré-filtro antes do AG, cromossomo volta ao tamanho da v3 — pior que v3, piorando MAIS em instâncias grandes (-1,2%, -13,5%, -24,7%); causa: 51–90% dos pedidos caem no "lote não otimizado" (catch-all por segmento), tirando a maior parte da demanda da otimização
- Ver `services/optimizer/PARAMETROS.md` (seções v4/v4.1) para o detalhamento causal completo

**Passo OE1.2 — Análise estatística completa** ✅ concluído
- IC 95% (t-Student), Wilcoxon pareado (AG vs. cada baseline), ablação (7 estratégias), sensibilidade (`GA_POPULACAO`/`GA_GERACOES_V3`/`GA_CXPB`/`GA_MUTPB`, efeito ≤0,9%), Pareto consolidado
- Resultados em `services/optimizer/resultados/` e `docs/oe1-analise-v4_1.md`, `docs/oe1-tabela-resumo-v4*.md`, `docs/oe1-pareto-*.png`

**E5 — Job de casamento** ✅ concluído, escopo ampliado a pedido do usuário em 28/11/2026 (commits `17101cf`, `3a447e0`)
- Serviço que cruza `IntencaoCompra` ativas × `DisponibilidadeFornecedor` vigentes (mesmo produtoId × hubId)
- Cria `Lote` como `CANDIDATO` quando viável (soma das quantidades ≥ `quantidadeMinima`)
- `Produto.categoria` condiciona a regra: `PERECIVEL` só soma intenções recentes; `SENSIVEL` exige `documentacaoSimulada` + `DocumentoSimulado` ficticio; `ALTO_VALOR` dobra a `quantidadeMinima` efetiva
- Seleção limitada pela capacidade do hub (`HubLogistico.capacityM3`) quando há disputa — prioriza fornecedor com reputação ≥ limiar, depois menor desperdício
- Executado via `@Cron(EVERY_HOUR)` e via `POST /admin/casamento/executar` (manual, pra demo)
- Testes de casamento: perfeito, parcial, sem match, por categoria (`PERECIVEL`/`SENSIVEL`/`ALTO_VALOR`) e por capacidade do hub
- `test:rls`: 73 → 81 casos (21a–21h)

**F1 — Frontend: autenticação e catálogo** ✅ concluído (commit `2bb600c`, 01/12/2026)
- Next.js 16 App Router, SSR (não 14 — ver correção na seção 1)
- Páginas: `/` (catálogo, paginado via `?page=`), `/login`, `/registro` (toggle comprador/fornecedor)
- Padrão "backend for frontend": Server Actions chamam a API do NestJS só do lado do servidor; `accessToken`/`refreshToken` guardados em cookies `httpOnly` (15min/7d, mesmo TTL do backend) — navegador nunca vê o JWT bruto
- Estado "logado como X" na navbar vem de decodificar (não verificar) o payload do `accessToken` do próprio cookie — sem chamar `/auth/me` (que só existe pra comprador hoje)
- Sem refresh automático de token ainda — nenhuma página do F1 depende de dado autenticado do backend (catálogo é público); fica pro F2
- Componentes: `login-form`, `registro-form`, `produto-card`, `paginacao`, `navbar`
- Testado via `curl` + produto real criado no backend (sem navegador disponível na sessão) e confirmado pelo usuário no próprio navegador — 2 bugs reais corrigidos: preço sem formatação pt-BR (`R$ 35.50` em vez de `R$ 35,50`) e mensagem errada quando a página pedida está vazia mas existem produtos em outras
- `next build` + lint + `tsc --noEmit` limpos

---

### SEMANA 3: 5–9 dez (Frontend crítico + OE4 + polimento)

**F2 — Frontend: lotes e adesão** ✅ concluído (commits `6eaad0d` backend + `a5bfeaa` frontend, 02/12/2026)
- Lacuna encontrada antes de começar o frontend: não havia endpoint pro comprador descobrir lotes `ABERTO` nem ver o próprio histórico de `PedidoLote` (só o fornecedor tinha listagem). Resolvida com 2 rotas novas (`GET /lotes-abertos`, `GET /pedidos`) — **sem migration nova**, a política `lote_select_authenticated` e os GRANTs necessários já existiam desde a E1, comentados exatamente pra este cenário
- Dashboard comprador: `/intencoes` (criar/listar/cancelar `IntencaoCompra`), `/lotes` (lotes `ABERTO` + aderir), `/lotes/[id]` (**breakdown de rateio reproduzível** + status do pagamento), `/pedidos` (histórico)
- Dashboard fornecedor: `/fornecedor/disponibilidades` (criar/listar/encerrar vigência), `/fornecedor/lotes` (lotes próprios + filtro por status + confirmar/recusar `CANDIDATO`), `/fornecedor/lotes/[id]` (detalhe + repasse)
- Páginas protegidas por `exigirSessao()` novo em `lib/auth/session.ts` (redireciona pro `/login` se sessão/papel não bater)
- Bug real corrigido no componente `Paginacao` do F1: link de página só concatenava `?page=N`, quebrando quando a página já tinha outro filtro na query string (ex: `?status=ABERTO`)
- Testado manualmente via curl fim-a-fim (fornecedor → disponibilidade → comprador → intenção → job de casamento → confirmação → adesão → breakdown/pagamento), dados de teste removidos do banco de dev ao final. `tsc --noEmit` + `lint` + `next build` limpos

**F3 — Frontend: reputação** ✅ concluído (commits `e0e0ffd`+`e6650bd` backend + `127f0f8` frontend, 05/12/2026)
- **Bloqueio real encontrado antes de começar**: `fn_avaliacao_requer_entregue` só permite `Avaliacao` com `Lote` `ENTREGUE` ou `CANCELADO`/`FORNECEDOR_NAO_DESPACHOU`, mas nada no sistema levava um lote a esses estados (só existiam `CANDIDATO→ABERTO/CANCELADO`, E4). Resolvido com uma máquina de estados simulada (sem logística real), aprovada explicitamente antes de implementar: `ABERTO→FECHADO→DESPACHADO→ENTREGUE` + `FECHADO→CANCELADO` (`FORNECEDOR_NAO_DESPACHOU`) — ver `LotesService.fechar/despachar/entregar/marcarNaoDespachado`, rodando como `app_service` numa transação própria (mesmo padrão do job de casamento)
- Módulo novo `src/avaliacoes/`: `POST /avaliacoes` (comprador) + `GET /avaliacoes?fornecedorId=` (público, com média simples — não é o índice composto da OE4)
- Avaliação pós-entrega: `/pedidos/[id]/avaliar` (comprador) — formulário com estrelas (radio+label, sem JS) + comentário opcional; link "Avaliar" em `/pedidos` só aparece quando elegível
- Perfil de fornecedor público: `/fornecedores/[id]` (sem login) — nome, índice de reputação da OE4 (sempre "ainda não calculado" por agora) e histórico paginado de avaliações públicas
- **Achado real pelo e2e**: `Pagamento`/`Repasse` tinham `FORCE RLS` com só políticas de `SELECT` desde 26/11 — o `GRANT INSERT`/`UPDATE` do `app_service` (de 29/10) nunca tinha sido exercitado de verdade. Corrigido em migration separada (4 políticas novas)
- Mudança de comportamento deliberada: `Avaliacao` passou a ser pública para leitura (antes só o próprio comprador via `avaliacao_own`) — quebrou 2 asserções antigas do `test:rls` (casos 1/2, desde a E1), atualizadas com o motivo documentado
- `test:rls`: 81 → 88 casos (22a–22g); 219 unit + 100 e2e passando; `migrate diff --exit-code = 0`; lint/`tsc`/`next build` limpos

**OE4 — Reputação** ✅ concluído (commit `37c48b8`, 08/12/2026) — ver `docs/oe4-parametros.md` pro histórico completo de decisões
- **API de sentimento trocada 2x, por decisão do usuário**: Google Cloud NL (enunciado original, billing pré-pago inviável) → HuggingFace Inference API (grátis, decisão 1) → **transformers.js local** (decisão 2, depois de testar de verdade contra a conta real do usuário e confirmar `402 Purchase pre-paid credits` em 3 modelos diferentes — a rota "Inference Providers" da HF não tem mais tier grátis). Mesmo modelo do enunciado (`cardiffnlp/twitter-xlm-roberta-base-sentiment`), rodando via ONNX (`onnx-community/twitter-xlm-roberta-base-sentiment-ONNX`), sem chamada de rede em runtime
- 4 métricas operacionais com 2 ajustes forçados pelo schema real (`StatusIntencaoCompra` não tem `ACEITA`/`RECUSADA`; `Lote` não tem `updatedAt`) — ver seção 2 de `docs/oe4-parametros.md` pras fórmulas exatas
- Índice composto com pesos explícitos por métrica (30/20/20/15/15), substituindo a fórmula `0,4/0,6` do enunciado — decisão do usuário
- Dados simulados: 50 fornecedores com parâmetro **oculto** de qualidade (`thetaF`), nunca usado em nenhuma fórmula de score — só gera com ruído os dados observáveis. Mesma metodologia de validação sintética do OE1
- **Resultado honesto (primeira e única execução, nenhum parâmetro reajustado depois)**: Pearson r = 0,9428 — critério ≥0,6 **atingido**
- Achado real de RLS: `GRANT UPDATE` em `Fornecedor` pro `app_fornecedor` nunca tinha lista de colunas (cobria `reputationScore` também, só a DTO protegia) — corrigido pra só `name`
- `test:rls`: 88 → 94 casos (23a–23f)

**D1 — Deploy no Supabase** ✅ concluído (commit `5ac8539`, 09/12/2026) — ver `docs/deploy-supabase.md` pro runbook completo
- Projeto Supabase novo (não o de testes da E1); migrations aplicadas via `prisma migrate deploy` pela porta 5432 (direta) — este ambiente só alcança a 6543 (pooler em modo transação), que **trava** o `migrate deploy` por não suportar os advisory locks do Prisma Migrate
- 2 correções manuais de privilégio necessárias antes das migrations passarem (GRANT dos roles `app_*` a `postgres`; `GRANT CREATE ON SCHEMA public TO app_definer`, revogado depois)
- **3 achados reais pós-deploy, corrigidos**: (1) `DATABASE_URL` nunca deve autenticar como `postgres` — tem `BYPASSRLS` por padrão no Supabase, quebraria o fail-closed do projeto; corrigido pra autenticar como `app_backend`; (2) `anon`/`authenticated` ganharam `GRANT` automático (`REFERENCES`/`TRIGGER`/`TRUNCATE`) em toda tabela, via `ALTER DEFAULT PRIVILEGES` que o próprio Supabase configura — revogado (migration `20261209100000`, condicional, não afeta local); (3) `Usuario`/`SessaoRefreshToken`/`LogAuditoria` apareceram com RLS habilitada **sem nenhuma política** no Supabase (nenhuma migration deste repo fez isso) — quebrava login de verdade (`app_auth` via 0 linhas) — corrigido restaurando o desenho original (migration `20261209110000`)
- Achado lateral: `SET ROLE` sem `LOCAL` numa conexão ad-hoc via pooler vazou pra chamadas seguintes (Supavisor reusa a conexão de backend) — documentado como cuidado operacional
- `test:rls`: 94/94 casos + todos os de `rls-app-backend.sql` contra o Supabase, mesmos números do local; smoke test real (cadastro + login + catálogo) rodado e limpo depois
- Código não usa as chaves `SUPABASE_PUBLISHABLE_KEY`/`SUPABASE_SECRET_KEY` (gravadas no `.env` a pedido, sem uso real — só `DATABASE_URL`/`DIRECT_URL` via Prisma)

**E6 — Auditoria** ✅ concluído (branch: `feature/be-e6-auditoria`, 09/12/2026) — ver `docs/e6-auditoria.md` e o bloco na seção 5 acima
- Hash encadeado em `LogAuditoria`, calculado dentro de `fn_registrar_auditoria` (`SECURITY DEFINER`), não em `app_service` diretamente (opção B escolhida das 3 propostas em `design-backend.md`)
- Endpoint de verificação de integridade (admin): `GET /admin/auditoria/verificar`
- 3 bugs reais de cálculo/ordenação do hash corrigidos (timezone, precisão, concorrência) — ver `docs/e6-auditoria.md` seção 2

**E7 — SSE + Rate limiting** ✅ concluído (branch: `feature/be-e7-sse`, 11/12/2026)
- SSE (`GET /eventos/lotes/comprador`, `GET /eventos/lotes/fornecedor`): notifica mudança de status do lote, incluindo o momento `CANDIDATO→ABERTO` pro(s) comprador(es) cuja intenção casou (lacuna resolvida — `IntencaoCompra.loteId`, migration `20261211100000`, setado por `CasamentoService`)
- Barramento em memória (`EventosLoteService`, RxJS `Subject`), filtragem por identidade **no servidor** antes de qualquer escrita no stream — isolamento testado com 2 conexões HTTP reais (`test/eventos-sse.e2e-spec.ts`): quem não tem intenção/participação no lote nunca recebe o evento
- Rate limiting (`@nestjs/throttler`): limite global + limite mais estrito (`@Throttle`) em login/cadastro/refresh, valores lidos do `.env` a cada requisição — `test/rate-limiting.e2e-spec.ts` confirma o `429` real nas duas camadas
- `test:rls`: 100 → 103 casos (25a–25c); 275 unit + 103 test:rls + 105 e2e passando

---

## 8. CONVENÇÕES DE CÓDIGO

### Branches
```
feature/be-<etapa>-<descricao>   # backend
feature/fe-<etapa>-<descricao>   # frontend
feature/oe1-<versao>             # experimentos OE1
feature/be-oe4-<descricao>       # OE4
feature/d1-<descricao>           # deploy
```

### Commits
```
feat(be): <descrição>
feat(fe): <descrição>
fix(be): <descrição>
test(be): <descrição>
chore: <descrição>
```
Incluir ao final de cada commit:
```
Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01CkbnRSP5i5fdmNEuwBG4RE
```

### Estrutura de pastas
```
apps/
  backend/          # NestJS
    src/
      auth/         # E2
      catalogo/     # E3
      lotes/        # E4
      casamento/    # E5
      auditoria/    # E6
      reputacao/    # OE4
    prisma/
      schema.prisma
      migrations/
    test/
      rls/          # test:rls (casos numerados)
  frontend/         # Next.js (F1-F3)
services/
  optimizer/        # OE1 -- experimento Python (nao e worktree separado)
    PARAMETROS.md   # fonte/premissa de cada parametro, historico v1-v4.1
    resultados/
docker-compose.yml  # na raiz do repo, nao em services/
docs/
  decisions/        # D-A.md, D-B.md, D-C.md, D-D.md, D-E.md
  ACRESCIMOS_TCC2.tex
  oe1-*.md, oe1-*.png  # tabelas/graficos gerados pelos experimentos OE1
```

---

## 9. TESTES OBRIGATÓRIOS POR ETAPA

### test:rls (arquivo: `apps/backend/test/rls/`)
- Casos 1–14: ✅ passando (E1-E3)
- Casos 15a–15e: `app_admin` (E4 passo 4.1)
- Casos 16a–16d: `HubLogistico` (E4 passo 4.2)
- Casos 17a–17c: `IntencaoCompra` (E4 passo 4.3)
- Casos 18a–18e + 11c: `Lote` CANDIDATO/confirmação (E4 passo 4.4)
- Casos 19a–19c: adesão/rateio (E4 passo 4.5)
- Casos 20a–20f: `Pagamento`/`Repasse` (E4 passo 4.6)
- Casos 21a–21h: job de casamento (E5) — grants `app_service`, trigger `fn_lote_sensivel_requer_documentacao`, `DocumentoSimulado`
- Casos 22a–22g: escrow (fechar/despachar/entregar/marcarNaoDespachado, F3) — `app_service` grava `totalCost`/`costShare`/`dispatchDate`, trigger rejeita transição invalida, `avaliacao_select_publico`
- Casos 23a–23f: reputação (OE4) — `app_service` grava `reputationScore`/`sentimentScore`; `app_fornecedor` restrito a `Fornecedor.name`
- Casos 24a–24f: `fn_registrar_auditoria` (E6) — só `app_service`/`app_auth` tem `EXECUTE`; hash encadeia corretamente; `app_admin` lê `LogAuditoria` direto; `app_service` sem `SELECT` direto na tabela
- Casos 25a–25c: `IntencaoCompra.loteId` (E7) — `app_service` grava; `app_comprador`/`app_fornecedor` sem `UPDATE` nenhum em `IntencaoCompra`
- Total atual: **103/103 passando** (`rls-isolation.sql`, local e Supabase) + todos os casos de `rls-app-backend.sql`
- Próximos casos: conforme entidades novas das próximas etapas

### Cobertura mínima
| Módulo | Mínimo |
|--------|--------|
| auth | 70% (atual: ~87%) |
| common | 70% (atual: 88%) |
| catálogo | 70% (atual: 92%) |
| lotes (E4) | 70% (atual: ~94%) |
| casamento (E5) | 70% (atual: ~91%) |
| reputacao (OE4) | 70% |
| auditoria (E6) | 70% (atual: 80%) |
| eventos (E7) | 70% (atual: ~80%) |

---

## 10. LACUNAS CONHECIDAS (não bloqueiam — resolver nas etapas indicadas)

| Lacuna | Etapa |
|--------|-------|
| ~~Hash encadeado em LogAuditoria (quem calcula?)~~ — **resolvido em 09/12/2026**: `fn_registrar_auditoria` (`SECURITY DEFINER`), opção B das 3 propostas em `design-backend.md` — ver `docs/e6-auditoria.md` | — |
| `Avaliacao.sentimentScore`: app_service sem grant | OE4 |
| ~~`Lote.totalQuantidade` nunca mantido / capacidade do hub nunca checada~~ — **resolvido em 28/11/2026**: `CasamentoService` (E5) seta `totalQuantidade` na criação e respeita `HubLogistico.capacityM3` na seleção de candidatos (prioriza por reputação do fornecedor, depois menor desperdício) | — |
| ~~Descoberta de lote `ABERTO` pelo comprador — sem notificação~~ — **resolvido em 11/12/2026**: SSE (`GET /eventos/lotes/comprador`) notifica no momento `CANDIDATO→ABERTO`, via `IntencaoCompra.loteId` — ver seção 5 (E7) | — |
| ~~Escrow completo (`Lote` ganhar `FECHADO`/`DESPACHADO`/`ENTREGUE`; `Pagamento`/`Repasse` criados de verdade)~~ — **resolvido em 05/12/2026**: implementado como pré-requisito do F3 (`LotesService.fechar/despachar/entregar/marcarNaoDespachado`, migration `20261204120000`). Simulado (sem logística real) — `Pagamento` nasce no **fechamento** (quando `costShare` é finalmente conhecido), não na adesão como a decisão de 26/11 sugeria literalmente — ajuste explícito, aprovado antes de implementar | — |
| `PERECIVEL_JANELA_DIAS` (7), `ALTO_VALOR_FATOR_QUANTIDADE_MINIMA` (2) e `REPUTACAO_PREFERENCIAL_MINIMA` (4) são constantes fixas em `src/casamento/casamento.constants.ts` (decisão explícita do usuário em 28/11/2026: configuráveis no código, não no banco) — sem painel/endpoint pra ajustar em runtime | — |
| Acréscimos ao TCC: resultados v4, concorrência E4, usabilidade OE3, Pearson OE4 | Preencher após experimentos |

---

## 11. SINAIS DE PARADA — AGUARDAR APROVAÇÃO

Parar e mostrar ao João antes de continuar quando:
- Fim de qualquer etapa numerada (E4.1 até E7, F1-F3, OE4, D1)
- `migrate diff --exit-code` ≠ 0
- Critério de OE1 não atingido (não ajustar — reportar e aguardar)
- Qualquer decisão de schema que não esteja coberta por D-A a D-E acima
- Cobertura de testes < 70% em qualquer módulo novo

---

## 12. COMANDOS ÚTEIS

```bash
# Backend
cd apps/backend
npm run test:rls              # casos RLS
npm run test:cov              # cobertura
npx prisma migrate diff --exit-code  # deve retornar 0 ao fim de cada etapa

# Docker
docker compose up -d          # sobe Postgres local (docker-compose.yml fica na raiz do repo)

# OE1 (services/optimizer/ -- mesmo repositorio, nunca foi worktree separado)
cd services/optimizer && .venv/bin/python experimento_v4_1.py   # rodar experimento (sem ajuste de parâmetros)
```

---

*Última atualização: 13/12/2026 — Projeto hospedado pra defesa: backend no Render (https://compras-coletivas-backend.onrender.com), frontend no Vercel (https://compras-coletivas-amazonia.vercel.app), verificados ponta-a-ponta com `seed:demo` real e `GET /admin/auditoria/verificar` (`integra: true`). PARTE 4 (12/12/2026): todas as transições de lote ganharam UI; `GRANT USAGE ON SCHEMA public` versionado; `connection_limit` do Supabase subido de 1 pra 5. Achados reais documentados e não resolvidos: o e2e de concorrência do rateio ainda falha contra o Supabase sob 9 requisições simultâneas (não é o cenário da demonstração); `LogAuditoria` provou ser append-only de verdade até pro superusuário. Ver seção 5 e `docs/estado-final.md`. Os 4 OEs do TCC têm critério avaliado. Prazo de código funcional era 09/12/2026 — pendências restantes: ver `docs/estado-final.md` e `docs/roteiro-demo.md`*
