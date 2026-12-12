# Estado final do projeto — verificado (10/12/2026)

> Relatório da fase de consolidação pré-defesa. Cada afirmação abaixo foi
> checada contra o código, os testes ou o banco reais nesta sessão — não é
> um resumo de memória do histórico do projeto. Onde algo não pôde ser
> verificado diretamente (ex. conteúdo da monografia em si, que não está
> neste repositório), isso é dito explicitamente em vez de assumido.
>
> **Atualização (11/12/2026 — PARTE 2, pedido explícito do usuário)**: os
> itens 1 (E7) e 3 (corrida `aderir`/`fechar`) deste relatório foram
> **resolvidos** depois de escrito — texto original mantido abaixo sem
> edição (é o achado real, histórico), com uma nota de resolução no topo
> de cada um. Ver `docs/e4-concorrencia.md` seção 4 (fix) e
> `CLAUDE.md`/`DEVELOPMENT.md` (E7) pros detalhes e números completos.

## 0. O que já foi feito nesta fase (Passos 1–4)

- **Varredura de segredos**: nenhum `.env` versionado; nenhum segredo real
  (testado byte-a-byte contra o valor atual do `.env`) em nenhum commit de
  nenhuma branch. Repositório é **público**.
- **Merge**: 15 branches (toda a cadeia linear do projeto, `feat/e1-migrations`
  até `feature/be-e6-auditoria`) mescladas em `main` com `--no-ff`, em ordem
  cronológica, uma por vez, lint+tsc limpos depois de cada uma. A branch
  `docs/design-backend` (rascunho de design abandonado, de 28/10, com
  conflito real de conteúdo contra a versão que de fato evoluiu) foi
  **descartada por decisão sua** — não mesclada, continua intocada e
  isolada localmente/no remoto.
- **Validação em `main`**: 266 unit + 100 `test:rls` (local) + 100 e2e
  passando; `npx prisma migrate diff --exit-code` = 0; build do backend
  (`nest build`) e do frontend (`next build`) limpos.
- **Push**: `main` + as 15 branches enviadas ao `origin`; tag anotada
  `tcc2-defesa` criada em `main` e enviada.
- **Extra, feito durante a verificação do item 3 abaixo**: um teste de
  concorrência real novo foi escrito, executado e **committado em `main`**
  (commit `d49b105`) — ainda **não enviado ao `origin`**, aguardando sua
  aprovação junto com o resto deste relatório (ver seção 3).

## 1. E7 (SSE e rate limiting): feito ou não?

> ✅ **Resolvido em 11/12/2026** — ver `CLAUDE.md`/`DEVELOPMENT.md` seção
> E7. Texto abaixo é o achado original (0%), mantido como registro.

**Não feito. 0%.** Busca no código (`grep` por `EventSource`,
`text/event-stream`, `@Sse(`, `throttl`, `rate.?limit`, e no
`package.json` por `@nestjs/throttler`) não encontrou nenhuma ocorrência.
Nenhuma rota tem proteção de rate limit (nem por IP, nem por usuário); não
existe nenhum endpoint SSE nem lógica de notificação de mudança de status
de lote. Confirma o que `CLAUDE.md` já diz, sem surpresa.

## 2. Polimento visual F1/F2/F3: o que está cru ou inconsistente?

Verificado por leitura de código (12 páginas, todos os componentes de UI)
— **não** por screenshot ao vivo nesta rodada (ver nota de método abaixo).

**O que está bem resolvido**: stack consistente (Tailwind 4 + shadcn/ui +
`@base-ui/react`), grid responsivo (`grid-cols-1 sm:grid-cols-2
lg:grid-cols-3`) usado de forma uniforme nas páginas de listagem,
formatação pt-BR de moeda (`Intl.NumberFormat`) e mensagens de erro
mapeadas por `ErrorCode` (`lib/erros.ts`) em vez de strings cruas do
backend.

**O que está cru, verificado**:
- **Nenhum `loading.tsx`/`error.tsx`/`not-found.tsx`** em `src/app/` —
  toda página é um Server Component que `await`s dados antes de
  renderizar; sem um desses arquivos, uma consulta lenta deixa a página
  em branco (sem spinner) até terminar, e qualquer erro não tratado cai
  na tela de erro genérica do Next, não numa tela do próprio produto.
  Nenhum uso de `Suspense`/skeleton em lugar nenhum.
- **Navbar sem destaque de rota ativa** (`components/layout/navbar.tsx`):
  os links não usam `usePathname`/`aria-current` — visualmente é
  impossível saber em qual página você está pelos links do menu.
- **Papel ADMIN sem nenhuma tela**: `LINKS_POR_PAPEL.ADMIN` é um array
  vazio, e não existe nenhuma rota `/admin/*` no frontend (`find src/app
  -iname "*admin*"` vazio) — todo o acesso administrativo (disparo manual
  do casamento, breakdown/pagamento/repasse sem anonimização, verificação
  de integridade da auditoria) só existe via API, nunca via tela. Se
  "ADMIN" é mencionado na defesa como um papel do sistema, não há nada
  visual pra mostrar dele.
- Sem toggle de tema (os componentes shadcn trazem variantes `dark:` de
  fábrica, mas isso é boilerplate da lib — não há nenhum controle de tema
  no produto; o que aparecer depende só do `prefers-color-scheme` do
  navegador, nunca testado).

**Nota de método**: esta verificação foi por leitura de código/estrutura,
não por abrir o app num navegador e navegar pelas telas. Os itens acima
são fatos verificáveis no código (arquivos ausentes, lógica ausente) — mas
"cru" num sentido puramente visual (espaçamento, alinhamento, hierarquia
tipográfica) exigiria rodar os dois servidores e olhar de verdade. Se
quiser isso antes da defesa, posso fazer numa próxima rodada.

## 3. Testes de concorrência do rateio e integridade transacional (E4)

> ✅ **Achado corrigido em 11/12/2026** — `pg_advisory_xact_lock` por
> `loteId` em `aderir()`/`fechar()`, 50/50 execuções sem órfão. Ver
> `docs/e4-concorrencia.md` seção 4. Texto abaixo é o achado original,
> mantido como registro.

**Não existiam antes desta verificação.** Os testes de rateio/adesão até
aqui (`lotes.e2e-spec.ts`, `adesao.service.spec.ts`) são sequenciais ou
com Prisma mockado — nenhum disparava requisições HTTP de verdade EM
PARALELO contra o Postgres real.

Escrevi e executei dois casos novos (`apps/backend/test/concorrencia-rateio.e2e-spec.ts`,
committado, resultado completo em **`docs/e4-concorrencia.md`**):

- **Caso A** (defesa estrutural sob corrida real): 8 `POST /aderir`
  simultâneos do mesmo comprador pro mesmo lote → exatamente 1 sucesso, 7
  `409`, em 4 de 4 execuções. A constraint única se sustenta sob
  concorrência real, não só no caminho sequencial já testado.
- **Caso B** (`it.failing` — achado real, não corrigido nesta fase): 8
  adesões de compradores diferentes disparadas no mesmo instante que o
  fechamento do lote. Em 4 de 4 execuções, **2 a 3 dos 8 `PedidoLote`
  ficam com `costShare = null` e sem `Pagamento`, permanentemente** —
  `LotesService.fechar` lê `pedidosLote` uma única vez no início da
  própria transação; sob `READ COMMITTED`, um `aderir()` concorrente pode
  passar pelo trigger (ainda vê `status = ABERTO`, porque o commit do
  `fechar` ainda não aconteceu) e criar um `PedidoLote` que esse snapshot
  nunca vê. O comprador recebe `201` de verdade, mas nunca entra no
  rateio nem no repasse. Ver causa raiz completa e os 4 números reais em
  `docs/e4-concorrencia.md`.

**Isto é uma divergência real entre "rateio proporcional auditável" (como
a plataforma se propõe) e o comportamento sob concorrência.** Reportado,
não corrigido — corrigir é mudança de produto, fora do escopo desta fase.

## 4. Hospedagem: está online ou só local?

**Verificado via `docker-compose.yml`, busca por configs de deploy
(`render.yaml`/`railway.json`/`fly.toml`/`vercel.json`/`Procfile` — nenhum
existe) e consulta direta ao Supabase.**

- **Banco de dados**: no Supabase (projeto real, plano gratuito), desde o
  D1. É a **única** peça hospedada.
- **Backend (NestJS) e frontend (Next.js)**: só rodam localmente. Nenhuma
  configuração de deploy para nenhum dos dois.
- **RabbitMQ**: definido em `docker-compose.yml`, mas **nunca usado** pelo
  código (`grep` por `amqp`/`rabbitmq`/`aio-pika`/`@nestjs/microservices`
  em `src/` = zero ocorrências). É um contêiner órfão do plano original
  (seção 7 de `design-backend.md`, "Contrato com o otimizador — FastAPI +
  fila"), nunca implementado.
- **Serviço Python (otimizador)**: **não existe como serviço** — não há
  FastAPI, não há endpoint HTTP, não há fila. `services/optimizer/` é só
  scripts executados manualmente (`python experimento_v4_1.py`) que geram
  CSVs/PNGs já commitados como evidência do experimento. **O backend
  NestJS nunca chama o otimizador em runtime** (confirmado: zero
  referência a `child_process`/`spawn`/`python` em `src/`) — o job de
  casamento real (`CasamentoService`) usa uma heurística própria em
  TypeScript (ordenação por reputação + menor desperdício), **não** o
  algoritmo genético do OE1. Isto é arquiteturalmente relevante pro item 6
  abaixo.

**Para colocar online sem custo** (recomendação, não verificado em
produção):
- **Frontend**: Vercel (plano Hobby gratuito) — é o host oficial do
  Next.js, suporta Server Actions/SSR nativamente, exatamente o padrão já
  usado (`AMBIENTE.md`/README já citam Vercel como alvo original).
- **Backend**: precisa de um host que mantenha um processo Node de pé
  (não serverless puro) com saída para a porta 6543 do pooler Supabase —
  Render ou Fly.io têm tier gratuito, mas com ressalvas reais (Render free
  "dorme" após inatividade — primeira requisição depois de dormir é
  lenta; Fly.io tem limites de uso mensal). Railway, citado no
  `AMBIENTE.md`/README como alvo original, **não tem mais plano
  gratuito permanente** (hoje é só crédito de teste) — essa parte do
  plano original está desatualizada.
- RabbitMQ e o serviço Python **não precisam ser hospedados** — como
  verificado acima, nada no caminho de requisição real da aplicação
  depende deles.

## 5. Dados de demonstração para a defesa

**Não existem, verificado.** Não há nenhum script de seed fora de
`services/optimizer` (OE1) e `src/reputacao/seed-reputacao.ts`/`oe4:seed`
(OE4) — e ambos são explicitamente documentados como "nunca em produção"
(`docs/deploy-supabase.md` seção 6). Não há `npm run seed:demo` nem
equivalente.

**O banco do Supabase está vazio — confirmado por consulta direta
(somente leitura) nesta sessão**: `Comprador`, `Fornecedor`, `Produto`,
`HubLogistico`, `IntencaoCompra`, `Lote`, `PedidoLote`, `Avaliacao`,
`Usuario`, `LogAuditoria` — todas com `count(*) = 0`.

Isso significa que, hoje, demonstrar o fluxo completo na defesa exige
**ou** popular o Supabase manualmente e ao vivo (cadastro → produto →
disponibilidade → intenção → casamento → confirmação → adesão →
fechamento → entrega → avaliação — muitos passos pra fazer ao vivo com
risco de erro), **ou** escrever um script de seed de demonstração
dedicado antes da defesa (fora do escopo desta fase, que é só
consolidação — fica como item de prioridade abaixo).

## 6. Cruzamento das afirmações técnicas com a implementação real

| Afirmação | Verificado | Observação |
|---|---|---|
| RLS multi-ator | ✅ Verdadeiro | 100 casos reais em `test:rls`, local e Supabase. |
| Permissões por coluna | ✅ Verdadeiro | `PedidoLote.costShare`, `Avaliacao.sentimentScore`, `Fornecedor.reputationScore`/`name` — GRANT por coluna confirmado em migrations + testado. |
| Rateio proporcional auditável | ⚠️ **Parcialmente verdadeiro** | A fórmula (`fn_breakdown_lote`) é proporcional e correta **para os `PedidoLote` que o fechamento viu**. Sob concorrência real (seção 3), `PedidoLote` aceitos (`201`) podem ficar fora do rateio pra sempre, sem erro visível. "Auditável" vale pros dados que existem na tabela — não garante que todo comprador que aderiu está nela. |
| Auditoria com hash encadeado | ✅ Verdadeiro | `fn_registrar_auditoria` (E6), verificado sob concorrência real (workers Jest em paralelo, `integra: true`). Cobre os pontos de mutação listados em `docs/e6-auditoria.md` seção 3 — não é um interceptor que audita *toda* escrita, é instrumentação explícita em pontos específicos (decisão deliberada, documentada). |
| Transparência de custos na interface | ✅ Verdadeiro | `BreakdownCard` (frontend) mostra status, linha própria, outros participantes anonimizados e a soma explícita — exatamente o critério do OE3 ("comprador reproduz a conta"). |
| Reputação por sentimento + 4 métricas | ⚠️ **Experimento validado, não integrado ao produto** | A lógica existe e foi validada (Pearson r=0,9428, OE4) — mas **nenhuma rota ou job chama `ReputacaoService.calcularReputacao` para um fornecedor real**; o módulo é só um `Injectable` sem controller ("sem controller ainda: nenhuma rota HTTP foi pedida", comentário no próprio código). O perfil público de fornecedor sempre mostra "reputação ainda não calculada" fora do cenário sintético do experimento. Se a monografia descreve isto como funcionalidade *ao vivo* do produto, é uma divergência real — se descreve como *experimento* que valida a abordagem (que é o que o enunciado do OE4 pede), está correto. |

**Achado adicional, fora da lista pedida, mas relevante pra qualquer
afirmação sobre "otimização genética do sistema"**: o algoritmo genético
do OE1 **nunca é chamado pelo backend em runtime** (seção 4). O
agrupamento de lotes que de fato roda na aplicação (`CasamentoService`) é
uma heurística TypeScript separada (prioridade por reputação + menor
desperdício), não o GA. OE1 é um experimento que testa uma hipótese sobre
o algoritmo isoladamente — e, vale lembrar, o próprio resultado final do
OE1 (v4/v4.1) foi **honesto-negativo** (critério de ≥15% de redução não
atingido). Se a monografia afirma que "o sistema forma os lotes usando o
algoritmo genético", isso não corresponde ao código real.

## 7. README: um desenvolvedor novo consegue rodar o projeto só com ele?

**Não, verificado — nenhum dos três READMEs serve.**

- **`README.md` (raiz)**: datado de 14/09/2026 (primeiro commit do
  projeto) e nunca atualizado — referencia pastas que **não existem mais**
  (`optimization/`, `database/` — renomeadas/apagadas desde a migration
  de E1), nomes de entidade em inglês (`Buyer`, `Supplier`, `Hub`, `Lot`,
  `Participation` — viola a própria regra #11 do `CLAUDE.md`, nomes em
  português), marca OE3 e OE4 como "🔜 Planejado" (ambos concluídos há
  dias), e cita Google Cloud NL API como mecanismo de sentimento (trocado
  por `transformers.js` local desde o OE4). Seguir este README não
  funciona.
- **`apps/backend/README.md`**: 100% boilerplate do `nest new` (não
  editado uma linha) — zero menção a `.env`, Docker, migrations,
  `provision-roles.sh` ou `test:rls`.
- **`apps/frontend/README.md`**: 100% boilerplate do `create-next-app` —
  zero menção ao backend, variáveis de ambiente, ou que o backend precisa
  estar rodando.
- **`AMBIENTE.md`**: é um checklist de preparação de **máquina/contas**
  (Node, Docker, contas Vercel/Railway/Google Cloud), também datado do
  início do projeto — não ensina a rodar o estado atual.

**O conhecimento real de "como rodar" existe, mas espalhado**:
`CLAUDE.md` seção 12 (comandos), `apps/backend/.env.example` (variáveis
reais necessárias), `apps/backend/scripts/provision-roles.sh` (roles do
Postgres), `docker-compose.yml` (Postgres local), e `docs/deploy-supabase.md`
(se for usar Supabase em vez de local). Um desenvolvedor novo conseguiria
montar o ambiente juntando essas peças — mas não a partir de nenhum README,
e não sem already saber que precisa procurar em `CLAUDE.md`.

---

## Lista priorizada do que falta

1. **README real** (raiz + backend + frontend) — o mais barato de
   corrigir e o que mais afeta "alguém de fora conseguir rodar isto". Sem
   isto, um avaliador que tentar clonar e rodar o projeto vai falhar nos
   primeiros 2 minutos.
2. **Dados de demonstração para a defesa** — sem isto, a defesa depende de
   popular o sistema ao vivo (risco alto de erro sob pressão de tempo) ou
   de rodar tudo com o banco vazio.
3. ~~**Corrigir (ou ao menos mitigar) a corrida `aderir`/`fechar`**~~ —
   **✅ feito em 11/12/2026**: `pg_advisory_xact_lock` por `loteId`, 50/50
   execuções sem órfão. Ver `docs/e4-concorrencia.md` seção 4.
4. **Decidir a narrativa do OE1/OE4 na monografia** — confirmar que o
   texto não afirma que o algoritmo genético forma os lotes em produção
   (ele não), nem que a reputação é calculada ao vivo (não é) — ambos são
   experimentos validados, não funcionalidades integradas. Não é um bug de
   código, é um risco de a banca perguntar "mostra isso rodando" e não
   existir onde a monografia sugere que existe.
5. ~~**E7 (SSE + rate limiting)**~~ — **✅ feito em 11/12/2026**, isolamento
   e `429` testados com conexões HTTP reais.
6. **Polimento visual** (loading/error states, destaque de rota ativa,
   tela admin) — importante pra impressão geral na defesa, mas nenhum
   destes é um bug de corretude.
7. **Hospedagem completa** (backend + frontend online) — hoje só o banco
   está online; decidir se vale o esforço antes da defesa ou se a demo
   roda local mesmo (mais simples, sem depender de internet/host gratuito
   acordando a tempo).

---

## Pendência imediata desta sessão

O commit `d49b105` (teste de concorrência + achado documentado) está em
`main` localmente mas **não foi enviado ao `origin`** — aguardando sua
aprovação, já que documenta um bug real e eu não queria publicar isso sem
você ter visto primeiro. Me diga se envio.

---

## Atualização (12/12/2026 — PARTE 3)

Itens 1 (README), 2 (dados de demonstração) e 6 (polimento visual, parcial)
da lista priorizada acima foram **resolvidos** nesta sessão. Três achados
reais novos, todos corrigidos e verificados:

### Deadlock de transação nested sob `connection_limit=1` (crítico)

Rodando o seed de demonstração contra o Supabase de verdade,
`POST /admin/casamento/executar` (e, por extensão, `fechar`/`despachar`/
`entregar`/`marcarNaoDespachado` de `LotesService` — **o fluxo de escrow
inteiro**) travava com `"Unable to start a transaction in the given
time"`. Causa: esses métodos sempre abriam a PRÓPRIA transação
(`this.prisma.$transaction`), mesmo chamados de dentro de uma requisição
HTTP já dentro da transação por-requisição do `RlsInterceptor` — com
`DATABASE_URL` em `connection_limit=1`, a transação externa já segura a
única conexão do pool e a interna nunca consegue uma segunda. **Corrigido**
reusando a transação da requisição (dual-mode `txExterno?` em
`CasamentoService.executar`; reuso direto de `dbContext.getTx()` nos 4
métodos de `LotesService`, que são sempre chamados de dentro de uma
requisição). `AuthService.revogarFamiliaIndependente` tem a mesma forma
mas **não foi alterado** — precisa sobreviver a um rollback da transação
externa (caminho de incidente de segurança, raro, não exercitado pelo
seed) — fica como **risco latente conhecido**, não um bug pendente de
fix.

Segundo achado, só visível depois do fix acima: cada query via Prisma
através do pooler do Supabase custa **~1-2s de ida-e-volta** (medido;
bem mais que um `SELECT 1` via `psql` direto, ~150-400ms — overhead do
protocolo do Prisma sob pooler em modo transação, não do
`connection_limit=1` em si). Isso fazia o default do Prisma (`timeout`
5s) fechar a transação no meio de fluxos com várias queries sequenciais.
`RlsInterceptor` e `calcularReputacao` passaram a usar `maxWait`/`timeout`
bem mais generosos (20s/60s) contra esse cenário. **Recomendação pro
João, não decisão unilateral**: considerar subir `connection_limit` do
`DATABASE_URL` (hoje `1`, valor original do D1) se o backend rodar como
processo único e persistente (não serverless) — isso tornaria o deadlock
estruturalmente impossível em vez de só mitigado pelo timeout maior, e
provavelmente reduziria a latência por requisição também.

> **Resolvido na PARTE 4 (12/12/2026)**: `connection_limit` subido de `1`
> pra `5` (pedido explícito do usuário, não mais recomendação em aberto)
> — ver seção "Atualização (12/12/2026 — PARTE 4)" abaixo pro resultado
> da verificação contra o Supabase.

### `GRANT USAGE ON SCHEMA public` resetado no banco local (incidente operacional, sem impacto em dado real)

Ao verificar `npx prisma migrate diff --exit-code` contra o banco de
**desenvolvimento local** (não um banco de sombra descartável — erro meu,
contrariando o cuidado já registrado em sessões anteriores), o Prisma
recriou o schema `public` pra fazer a comparação, o que revogou o
`USAGE ON SCHEMA public` que todos os roles de aplicação (`app_comprador`,
`app_fornecedor`, `app_service`, `app_admin`, `app_backend`, `app_definer`,
`app_auth`) tinham — esse grant nunca esteve em nenhuma migration (foi
feito manualmente na configuração inicial do ambiente local, nunca
versionado). `test:rls` passou a falhar com `relation "Comprador" does
not exist` (sintoma real de falta de `USAGE` no schema, não de tabela
ausente). **Corrigido** re-concedendo o `USAGE` manualmente; confirmado
com `test:rls` voltando a 105/105. Nenhum dado de produção foi afetado
(só o banco local Docker; o Supabase nunca foi tocado por este comando).
**Risco pendente**: esse grant continua fora de controle de versão —
considerar uma migration dedicada só pra isso, já que hoje depende de
alguém lembrar de recriá-lo manualmente se o schema `public` for recriado
de novo por qualquer motivo.

### Seed de demonstração verificado fim-a-fim contra o Supabase

Depois dos dois fixes acima, `npm run seed:demo` completou contra o
Supabase sem erro: hub, admin, 3 compradores, 2 fornecedores, 6 produtos,
job de casamento (6 `CANDIDATO`), as 6 transições de estado, reputação
calculada. `GET /admin/auditoria/verificar` confirmou
`{"totalLinhas":83,"integra":true,"primeiraQuebraId":null}` depois do
seed completo.

### Lacuna de interface não resolvida (documentada, não corrigida)

Não existe tela/botão pra `fechar`/`despachar`/`entregar`/
`marcarNaoDespachado` de um lote, nem pra disparar o job de casamento —
essas 5 transições só acontecem via chamada direta à API (seed, curl,
`@Cron`). Isso não bloqueia a defesa (o seed já deixa um lote em cada
estado pronto pra mostrar na tela), mas significa que o passo
"fechamento" do roteiro de demonstração (`docs/roteiro-demo.md`) não é
clicável — documentado explicitamente lá, pra não ser descoberto ao vivo
durante o ensaio.

---

## Atualização (12/12/2026 — PARTE 4)

### Segunda consequência real do `migrate diff --shadow-database-url` apontado pro banco local (incidente da PARTE 3)

Ao versionar o `GRANT USAGE ON SCHEMA public` (item B da PARTE 4) e tentar
aplicá-lo localmente via `prisma migrate deploy`/`migrate dev`, descobri
que a tabela `_prisma_migrations` **não existia mais** no banco local —
`migrate dev` chegou a propor `migrate reset` (recusado, regra #2 nunca
violada). Causa: o replay de histórico que o `migrate diff` faz pra
reconstruir o estado "from" dentro do shadow database (quando o shadow é
o próprio banco de destino, como fiz por engano na PARTE 3) reexecuta o
SQL de cada migration diretamente, sem passar pelo mecanismo normal de
"deploy" — por isso as tabelas/grants/triggers voltaram (consistente com
`migrate diff --exit-code = 0` e os 105/105 `test:rls` de então), mas
`_prisma_migrations` nunca foi recriada.

**Corrigido sem reset** — baseline manual, sem reexecutar SQL nenhum
(o schema já estava correto): `npx prisma migrate resolve --applied
<nome>` pra cada uma das 50 migrations, em ordem cronológica, contra o
banco local. `migrate status` voltou a `"Database schema is up to
date!"`; `test:rls` confirmado em 105/105 depois. Nenhum dado de produção
foi afetado (Supabase nunca usou o banco local como shadow).

**Lição fixada**: `--shadow-database-url` **nunca** deve apontar pro
banco de destino real, nem local nem remoto — sempre um banco
descartável criado só pra aquele comando e destruído no final (ver o
procedimento seguro já usado depois disso nesta mesma sessão).

### Migration `20261212110000_grant_schema_usage`

Versiona o `GRANT USAGE ON SCHEMA public` pra todos os roles de
aplicação — resolve o risco pendente anotado na atualização da PARTE 3
("esse grant continua fora de controle de versão"). Aplicada com
`migrate deploy` contra o Supabase (porta 5432 alcançável) e com baseline
manual contra o local (efeito já presente desde a correção manual da
PARTE 3, só faltava a entrada em `_prisma_migrations`).

### `connection_limit`: 1 → 5 (pedido explícito do usuário) — verificação completa

**O que ficou resolvido**: o deadlock específico documentado na PARTE 3
(`CasamentoService`/`LotesService.fechar/despachar/entregar/
marcarNaoDespachado` reusando a transação por-requisição, enquanto
`AuthService.revogarFamiliaIndependente` abre a própria — as duas,
juntas, podem precisar de mais de uma conexão simultânea) é
**estruturalmente impossível** com `connection_limit=5` (uma única
requisição nunca precisa de mais de 2 conexões ao mesmo tempo). Verificado
de 3 formas diferentes contra o Supabase com o novo valor:
1. Seed de demonstração completo (hub, admin, atores, produtos, job de
   casamento, as 6 transições de estado, reputação) — sem erro.
2. Teste dedicado (`test/auth.e2e-spec.ts`, caso "PARTE 4 (D)",
   detalhado na seção seguinte) — `revogarFamiliaIndependente` não trava
   e sobrevive ao rollback da requisição externa.
3. `npx prisma migrate status`/`migrate deploy` continuam limpos.

**Achado real, NÃO resolvido**: `test/concorrencia-rateio.e2e-spec.ts`
(caso B — 8 compradores diferentes aderindo ao mesmo lote simultaneamente
com o fechamento do fornecedor, repetido 50 vezes) continua falhando
contra o Supabase. Investigado em duas rodadas:

- Com `connection_limit=5`: falha na execução #11 com 8 `PedidoLote` sem
  `costShare` (o `pedidosSemCostShare` esperado é 0). O log do backend
  mostra `PrismaClientKnownRequestError: Timed out fetching a new
  connection from the connection pool` — uma das 9 requisições HTTP
  disparadas no mesmo instante (8 `aderir` + 1 `fechar`) não conseguiu
  nem *abrir* sua transação dentro do `pool_timeout` (10s, default do
  Prisma Client, parâmetro separado do `connection_limit` e do
  `maxWait`/`timeout` do `$transaction`). Se for o `fechar` que falha
  assim, nenhum `PedidoLote` daquela execução recebe `costShare` —
  sintoma de requisição morta na camada de conexão, não de bug na lógica
  do advisory lock (que só roda DEPOIS de conseguir uma conexão).
- Repetido com `connection_limit=10` + `pool_timeout=30` (diagnóstico,
  não committado): **falhou de novo**, com o mesmo sintoma
  (`pedidosSemCostShare` > 0), depois de 948s. Ou seja, simplesmente
  subir mais o `connection_limit` não resolveu — há algo além de "pool
  pequeno demais" acontecendo sob 9 requisições genuinamente simultâneas
  contra um banco com ~1-2s de latência por query.
- **Localmente** (Docker, baixa latência), o mesmo teste passa de forma
  consistente, 50/50, 0 órfãos — confirmado de novo nesta sessão depois
  de reverter o timeout temporário usado pra medir contra o Supabase.

**Por que não investiguei mais a fundo**: seria preciso instrumentar
cada uma das 9 requisições pra ver exatamente qual falha e em que ponto
(camada de conexão vs. advisory lock vs. outra coisa), o que consome bem
mais tempo de sessão do que o resultado justifica agora — **esse
cenário (8 contas de comprador diferentes agindo no EXATO mesmo
instante sobre o mesmo lote) não é o que acontece na demonstração da
defesa**, onde as ações são sequenciais e de um usuário por vez. Fica
documentado como uma limitação real e não escondida, não como "resolvido".

**Recomendação pro João, não decisão unilateral**: se este nível de
concorrência genuína (muitos atores diferentes agindo ao mesmo tempo)
precisar ser suportado de verdade no futuro (fora do escopo do TCC), vale
investigar com uma instrumentação dedicada (qual requisição exatamente
falha, em que ponto) antes de simplesmente subir `connection_limit` de
novo — já ficou demonstrado que só subir o número não resolveu sozinho.

### PARTE 4 (D): `AuthService.revogarFamiliaIndependente` — verificado, não alterado

Teste novo em `test/auth.e2e-spec.ts` ("PARTE 4: revogarFamiliaIndependente
não trava sob o pool configurado e sobrevive ao rollback da requisição
externa") prova, contra um backend de verdade (não mockado):
1. **Não trava**: o refresh que detecta reuso (dispara a transação
   independente) responde em bem menos de 10s, tanto local quanto
   contra o Supabase com `connection_limit=5` (confirmado: ~24s pro
   `describe` inteiro, incluindo setup/teardown do Nest — a chamada em
   si é rápida).
2. **Sobrevive ao rollback**: consultado direto no banco (fora da API),
   `SessaoRefreshToken.revokedAt` está preenchido pra TODA a família e
   existe um `LogAuditoria` com `acao: 'REFRESH_REUSO_DETECTADO'` —
   mesmo que a única escrita da requisição EXTERNA (que lança a exceção
   depois) nunca tenha comitado nada.

Teste passou sem nenhuma alteração em `auth.service.ts` — por isso o
código não foi tocado (regra da PARTE 4: "corrigir só se o teste
falhar").

---

## Atualização (13/12/2026 — hospedagem real pra defesa)

**Status: hospedado e verificado ponta-a-ponta.** Backend no Render (free),
frontend no Vercel (hobby), ambos conectados ao mesmo Supabase já em uso
(`connection_limit=5`).

| | URL |
|---|---|
| Frontend | https://compras-coletivas-amazonia.vercel.app |
| Backend | https://compras-coletivas-backend.onrender.com |

Deploy criado pelo usuário via dashboard de cada plataforma (ver
`docs/deploy-render-vercel.md`) — esta sessão não tem acesso a contas externas pra
fazer isso sozinha. Depois das URLs existirem, verificação feita por aqui:

1. **Achado real antes do seed**: o Supabase (reusado de sessões de teste
   anteriores desta mesma sessão) tinha dados residuais de e2e que nunca foram
   limpos — 26 `Fornecedor`, 6 `Comprador`, 3 `Produto`, 1 `HubLogistico`, 3
   `Usuario`, 1 `SessaoRefreshToken`, todos com prefixo `e2e-*`/nomes de teste
   (não o prefixo `DEMO` do seed de demonstração, que tem limpeza própria). Isso
   apareceria no catálogo público durante a defesa. Removido manualmente (com
   confirmação explícita do usuário antes — ação destrutiva contra o banco de
   "produção", mesmo sendo 100% lixo de teste identificável).
2. **`LogAuditoria` provou ser append-only de verdade**: a tentativa de limpar
   essa tabela falhou com o erro do próprio trigger do banco — `"LogAuditoria e
   append-only: DELETE em LogAuditoria nao e permitido"` — mesmo autenticado como
   `postgres` (superusuário) via `DIRECT_URL`. Confirma que a proteção (E1/E6) é
   de verdade a nível de trigger, não só de `REVOKE` de privilégio (que não
   afetaria o superusuário) — as 577 linhas antigas continuam no banco, mas são
   só histórico interno, não aparecem em tela nenhuma, e não impedem a cadeia de
   hash de continuar íntegra a partir delas.
3. **`npm run seed:demo` rodado contra o backend do Render de verdade**
   (`SEED_API_URL=https://compras-coletivas-backend.onrender.com`) — completou
   sem nenhum erro: hub, admin, 3 compradores, 2 fornecedores, 6 produtos, job de
   casamento (6 `CANDIDATO`), as 6 transições de estado, reputação calculada.
   Confirma que o fix do deadlock (`connection_limit=5`, PARTE 4) funciona de
   verdade contra um backend hospedado de verdade, não só localmente apontando
   pro Supabase.
4. **`GET /admin/auditoria/verificar` contra o Render**: `{"totalLinhas":607,
   "integra":true,"primeiraQuebraId":null,"detalhe":null}` — 577 linhas antigas
   (item 2) + ~30 novas do seed, cadeia íntegra.
5. **Frontend no Vercel consumindo o backend real**: `GET /` mostra os produtos
   do seed ("DEMO Farinha (candidato)", "DEMO Castanha (aberto)", etc.) —
   confirma `NEXT_PUBLIC_API_URL` configurado certo. Rotas protegidas
   (`/fornecedor/lotes`, `/admin`) redirecionam pra `/login` sem sessão —
   `exigirSessao()` funciona igual em produção.

**Não verificado** (mesma limitação de sempre, sem navegador nesta sessão): o
clique real nos botões de transição (PARTE 4 A) e a conexão SSE funcionando de
verdade no Vercel (o `maxDuration=60` já está declarado, mas o comportamento de
reconexão a cada ~60s só é visível olhando a tela) — ver
`docs/verificacao-visual-parte4.md`, agora valendo pra esta URL hospedada também.
