# Backend — Compra Coletiva B2B (NestJS)

API da plataforma de compra coletiva B2B (TCC2, UFJ). NestJS + Prisma + PostgreSQL
com **RLS multi-ator** (um role de banco por tipo de ator, nunca um "service role"
genérico com bypass). Veja o [`CLAUDE.md`](../../CLAUDE.md) da raiz pro histórico
completo de decisões e estado de implementação por etapa.

## Pré-requisitos

- Node.js 20+
- Docker (pro Postgres local) **ou** acesso a um Postgres 16+ já provisionado
  (ex: um projeto Supabase)
- `psql` no PATH (usado pelos scripts de RLS e de provisionamento de role)

## Instalação

```bash
npm install
```

## Variáveis de ambiente

Copie `.env.example` pra `.env` e ajuste:

```bash
cp .env.example .env
```

| Variável | Pra quê | Obrigatória |
|---|---|---|
| `DATABASE_URL` | conexão de runtime da app, role `app_backend` (NOINHERIT — nunca `postgres`, que tem BYPASSRLS no Supabase e quebraria o fail-closed do projeto) | sim |
| `DIRECT_URL` | conexão com privilégio de migração (`postgres` local, ou o role de migração do provedor) — nunca usada em runtime pela aplicação | sim |
| `JWT_SECRET` / `JWT_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN` | autenticação (E2) | sim |
| `THROTTLE_TTL_MS` / `THROTTLE_LIMIT` | rate limiting global (E7) — defaults 60000ms / 120 requisições, não precisa setar pra usar o default | não |
| `THROTTLE_AUTH_TTL_MS` / `THROTTLE_AUTH_LIMIT` | rate limiting mais estrito em login/cadastro/refresh (E7) — defaults 60000ms / 10 requisições | não |
| `SEED_API_URL` | URL do backend contra o qual `npm run seed:demo` roda (ver seção própria abaixo) — default `http://localhost:3000` | não |
| `PORT` | porta HTTP do Nest — default `3000` | não |

`HF_API_TOKEN`/`GOOGLE_CLOUD_PROJECT_ID`/`SUPABASE_PUBLISHABLE_KEY`/
`SUPABASE_SECRET_KEY` **não são lidas por nenhum código deste repositório** — a
análise de sentimento (OE4) roda localmente via ONNX
(`src/reputacao/sentimento.service.ts`), sem chamada de rede nenhuma em runtime, e o
código só fala com o Postgres via `DATABASE_URL`/`DIRECT_URL` (nunca via SDK do
Supabase). Não crie essas variáveis.

### Banco local (Docker)

```bash
docker compose up -d        # na raiz do repo -- sobe tcc_postgres (porta 5433)
```

Com o Postgres local rodando, descomente as linhas "DATABASE_URL local (Docker,
tcc_db)" já presentes (comentadas) no seu `.env` em vez das linhas do Supabase.

### Banco no Supabase

Aponte `DATABASE_URL` (via pooler, `pgbouncer=true&connection_limit=5`) e
`DIRECT_URL` (conexão direta, porta 5432 — a 6543/pooler em modo transação não
suporta os advisory locks do Prisma Migrate) pro seu projeto. Runbook completo,
incluindo os 3 achados reais de permissão do deploy original:
[`../../docs/deploy-supabase.md`](../../docs/deploy-supabase.md).

**`connection_limit=5`, não `1`** (PARTE 4, 12/12/2026): o valor original (`1`)
causava deadlock real quando um fluxo que reusa a transação por-requisição
(`CasamentoService`, `LotesService.fechar/despachar/entregar/marcarNaoDespachado`)
coincidia com `AuthService.revogarFamiliaIndependente` (que precisa de uma
transação própria, independente) — com só 1 conexão no pool, isso é deadlock
garantido; com 5, sobra conexão. **Esse deadlock específico está verificado como
resolvido**: seed de demonstração completo contra o Supabase (job de casamento + as
6 transições de estado) e o teste de `AuthService.revogarFamiliaIndependente`
(`test/auth.e2e-spec.ts`, caso "PARTE 4 (D)") sem erro.

**Achado real, não resolvido** (mesma verificação): o e2e de concorrência do
rateio (`test/concorrencia-rateio.e2e-spec.ts`, caso B — 8 compradores diferentes
aderindo ao mesmo lote simultaneamente com o fechamento, 50 corridas) continua
falhando contra o Supabase, mesmo testado até `connection_limit=10` — o sintoma é
"Timed out fetching a new connection from the pool" numa das 9 requisições HTTP
genuinamente simultâneas, não um bug de lógica (localmente, com latência baixa,
passa 50/50 de forma consistente). Esse é um cenário adversarial (9 requisições no
mesmo instante contra o mesmo lote) que não corresponde ao uso real da demonstração
— mas é uma limitação real de robustez sob esse tipo de carga que ficou documentada
em vez de forçada a passar. Ver `docs/estado-final.md` ("PARTE 4") pro
detalhamento completo.

**Latência observada contra o Supabase** (medida em 12/12/2026): cada query via
Prisma através do pooler custa ~1-2s de ida-e-volta (bem mais que um `SELECT 1` via
`psql` direto, ~150-400ms) — overhead do protocolo do Prisma sob pooler em modo
transação, não do `connection_limit` em si (confirmado comparando `connection_limit=1`
vs. `5`: a latência por query não muda). Por isso o `RlsInterceptor`
usa `maxWait`/`timeout` bem mais generosos que o default do Prisma ao rodar contra o
Supabase — ver o comentário em `src/common/rls.interceptor.ts`. Fluxos com várias
queries sequenciais (job de casamento, fechamento de lote) ficam perceptivelmente
mais lentos contra o Supabase do que localmente; isso é uma característica da
infraestrutura (região do projeto, pooler), não um bug pendente.

## Migrations

```bash
npx prisma migrate dev          # desenvolvimento local -- cria/atualiza o banco local
npx prisma migrate deploy       # aplica migrations pendentes num banco já existente (Supabase, CI)
npx prisma migrate diff --from-migrations ./prisma/migrations --to-schema-datamodel ./prisma/schema.prisma --exit-code
                                 # confirma que schema.prisma e as migrations descrevem o MESMO banco (deve retornar 0)
```

**Nunca** edite uma migration já aplicada — sempre crie uma nova. **Nunca** rode
`prisma migrate reset` contra um banco com dado que importa.

### Provisionar a senha do role `app_backend`

A migration de roles cria `app_backend` **sem senha**, de propósito (senha nunca vai
pro git). Depois de rodar as migrations, torne o login possível:

```bash
APP_BACKEND_PASSWORD='escolha-uma-senha' \
DIRECT_URL='postgresql://postgres:postgrespassword@localhost:5433/tcc_db' \
  bash scripts/provision-roles.sh
```

Use a mesma senha no `DATABASE_URL` do seu `.env` (role `app_backend`).

## Rodando a aplicação

```bash
npm run start:dev     # watch mode, localhost:3000 (ou $PORT)
```

## Seed de demonstração

`scripts/seed-demo.ts` — **separado** dos seeds de OE1 (`src/reputacao/seed-reputacao.ts`,
dados sintéticos pra validar a correlação do índice de reputação) e idempotente.
Cria, contra um backend **rodando de verdade** (via HTTP, exercendo RLS e auditoria
pelos mesmos caminhos de um usuário real):

- 3 compradores, 2 fornecedores, 6 produtos, 1 hub logístico, 1 conta admin
- 1 `Lote` em cada estado: `CANDIDATO`, `ABERTO`, `FECHADO`, `DESPACHADO`, `ENTREGUE`,
  `CANCELADO`
- Avaliações e reputação calculada pros 2 fornecedores

```bash
npm run start:dev &                       # backend precisa estar rodando
SEED_API_URL=http://localhost:3000 \
  npm run seed:demo
```

Credenciais impressas no final da execução são **claramente fictícias**
(`*.demo@example.com` / `DemoTcc2026!`) — o repositório é público, nunca aponte isso
pra um e-mail real. Rodar de novo é seguro: o script limpa qualquer dado do mesmo
prefixo (`DEMO`) antes de recriar.

Só 2 exceções passam por fora do HTTP (direto via Prisma, `DIRECT_URL`): criação do
hub logístico e do usuário admin (nenhum endpoint existe pra isso hoje) — mais o
cálculo de reputação (`calcularReputacao`), já que `ReputacaoService` ainda não tem
controller HTTP. Todo o resto (cadastro, intenção, disponibilidade, adesão, as 6
transições de estado do lote, avaliação) passa por requisições HTTP reais.

Depois de rodar, confirme a integridade da cadeia de auditoria (precisa de login
como o admin de demonstração):

```bash
curl -s http://localhost:3000/admin/auditoria/verificar -H "Authorization: Bearer $TOKEN"
# {"totalLinhas":83,"integra":true,"primeiraQuebraId":null,"detalhe":null}
```

Passo a passo completo de uma demonstração (telas, contas, resultado esperado em
cada passo): [`../../docs/roteiro-demo.md`](../../docs/roteiro-demo.md).

## Testes

```bash
npm run test          # unit (Jest, mocks -- nao toca banco)
npm run test:rls      # casos de isolamento por role -- PRECISA do Docker local rodando
                       #   (conecta direto em tcc_postgres via `docker exec`, nao usa .env)
                       #   exige APP_BACKEND_PASSWORD no ambiente (mesma senha do provisionamento acima)
npm run test:e2e      # integracao ponta-a-ponta (supertest, usa o .env real)
npm run test:cov      # cobertura (minimo 70% por modulo -- ver tabela no CLAUDE.md secao 9)
npm run lint           # oxlint --type-aware
npx tsc --noEmit
npm run build          # nest build
```

`test:rls` roda dois arquivos (`prisma/tests/rls-isolation.sql`,
`prisma/tests/rls-app-backend.sql`) via `scripts/test-rls.sh` — ambos falham
(`ON_ERROR_STOP=1` / `RAISE EXCEPTION`) se qualquer caso não passar. Estado atual:
103/103 casos (local **e** Supabase, verificado em 11/12/2026).

## Reproduzindo o OE4 (reputação)

```bash
npm run oe4:seed          # 50 fornecedores simulados, parametro oculto de qualidade (thetaF)
npm run oe4:correlacao    # Pearson entre o indice composto e thetaF -- resultado: r = 0,9428
```

Ambos rodam direto contra o Postgres via `DIRECT_URL` (bypassa RLS, mesmo padrão das
fixtures de teste) — não dependem do backend estar rodando. Detalhes das fórmulas e
pesos: [`../../docs/oe4-parametros.md`](../../docs/oe4-parametros.md).

## Estrutura

```
src/
  auth/         # E2 -- JWT + refresh + argon2id
  catalogo/     # E3 -- Produto, Fornecedor, HubLogistico, DisponibilidadeFornecedor
  lotes/        # E4 -- IntencaoCompra, Lote, PedidoLote, Pagamento, Repasse
  casamento/    # E5 -- job que cruza intencao x disponibilidade, cria Lote CANDIDATO
  eventos/      # E7 -- SSE de mudanca de status do lote
  auditoria/    # E6 -- hash encadeado + verificacao de integridade
  reputacao/    # OE4 -- indice composto (sentimento local + metricas operacionais)
prisma/
  schema.prisma
  migrations/   # RLS/trigger/CHECK/indice parcial em SQL raw dentro das migrations
  tests/        # rls-isolation.sql, rls-app-backend.sql (test:rls)
scripts/
  provision-roles.sh   # senha do role app_backend, fora de qualquer migration
  test-rls.sh           # roda os dois arquivos de teste de RLS
  seed-demo.ts          # dados de demonstracao (ver secao acima)
test/                   # e2e (supertest)
```
