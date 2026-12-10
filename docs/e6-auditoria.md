# E6 — Auditoria (hash encadeado): decisões e achados reais (09/12/2026)

> Resolve a pergunta em aberto desde a E1, registrada em
> `docs/design-backend.md` seção "Pergunta em aberto para a E6". Todos os
> achados abaixo são reais — pegos por testes reais (`test:rls` caso 24 e
> um smoke test com os e2e rodando de verdade), não hipotéticos.

## 1. Design: opção B (SECURITY DEFINER)

Das 3 opções levantadas em `design-backend.md` (conceder `SELECT` a
`app_service`; função `SECURITY DEFINER`; calcular o hash em TypeScript),
o usuário escolheu a **B**: `fn_registrar_auditoria`, dona `app_definer`
(mesmo papel, mesmo padrão de `fn_breakdown_lote`/`fn_pagamento_comprador`).
`app_service`/`app_auth` ganham só `EXECUTE`; `app_admin` ganha `SELECT`
direto na tabela (D-E), só pro endpoint de verificação de integridade.

`pg_advisory_xact_lock(hashtext('log_auditoria'))` serializa inserções
concorrentes — sem isso, duas transações lendo "o último `hashAtual`" ao
mesmo tempo bifurcariam a cadeia.

## 2. Três bugs reais, encontrados em sequência, cada um por um teste real

O caso 24 de `prisma/tests/rls-isolation.sql` (`fn_registrar_auditoria`)
recalcula o hash de uma linha gravada e compara com o `hashAtual`
gravado — exatamente a mesma receita que `AuditoriaService.verificarCadeia`
usa depois. Isso pegou os dois primeiros bugs antes de qualquer dado real
existir. O terceiro só apareceu rodando os testes e2e de verdade (workers
Jest em paralelo, concorrência real).

### 2.1 — `timestamptz` com offset vs. coluna sem timezone

`LogAuditoria.createdAt` é `DateTime @default(now())` no Prisma — mapeia
pra `timestamp(3)` **sem** timezone (o padrão; só viraria `timestamptz`
com `@db.Timestamptz` explícito, que não foi usado). A primeira versão da
função declarava `v_created_at timestamptz` e usava `v_created_at::text`
no hash — essa conversão inclui o offset (`...+00`). Mas o `INSERT` faz um
cast implícito `timestamptz → timestamp` (perde o offset) antes de
gravar. Qualquer releitura futura de `"createdAt"::text` (em QUALQUER
`TimeZone` de sessão, porque o tipo armazenado não tem mais zona) nunca
tem o `+00` que entrou no hash original. **Não era um problema de
timezone do caller** — era calcular o hash sobre uma representação
diferente da que fica gravada, pra sempre.

Fix (migration `20261209130000`): `v_created_at` declarada `timestamp`
(sem tz, mesmo tipo da coluna), atribuída via `now()::timestamp`. A
conversão `timestamptz → timestamp` ainda depende do `TimeZone` da
SESSÃO no momento da conversão — por isso a função também fixa
`SET "TimeZone" = 'UTC'` (migration `20261209121000`, decisão anterior a
este fix, mantida).

### 2.2 — Precisão: coluna é `timestamp(3)`, variável usava microssegundos

Corrigido o tipo, o caso 24d **continuou falhando**. Causa: a coluna é
`timestamp(3)` (milissegundos), mas `v_created_at timestamp` (sem
precisão explícita) fica com a precisão PADRÃO do PL/pgSQL —
microssegundos. O hash era calculado sobre o valor com microssegundos; o
`INSERT` arredonda pra milissegundos ao gravar; a releitura nunca bate.

Fix (migration `20261209140000`): `v_created_at timestamp(3) :=
now()::timestamp(3)` — o arredondamento acontece ANTES do hash ser
calculado, não depois (no `INSERT`).

### 2.3 — Concorrência real: `now()` congela no início da transação

Com os dois fixes acima, o caso 24 (transacional, sequencial) passou —
mas um smoke test rodando os testes e2e de verdade (múltiplos workers
Jest, cada um com sua própria conexão/transação, escrevendo auditoria
concorrentemente) mostrou `AuditoriaService.verificarCadeia` devolvendo
`integra: false` em dados 100% legítimos (nenhuma linha adulterada — a
cadeia estava genuinamente fora de ordem).

Causa: `v_created_at` era inicializada no próprio `DECLARE`, ou seja,
calculada com `now()` ANTES até de `PERFORM pg_advisory_xact_lock(...)`
rodar. `now()` fica congelado no início da TRANSAÇÃO inteira (não no
momento em que a função é chamada) — uma transação que começou mais cedo
mas fez mais trabalho antes de chegar em `fn_registrar_auditoria` (ex.:
`LotesService.fechar`, que roda várias queries antes do `registrar()`)
pode, ainda assim, **adquirir o lock advisory depois** de uma transação
que começou mais tarde. O lock serializa a ORDEM DE EXECUÇÃO da seção
crítica; `now()` não reflete essa ordem. `ORDER BY "createdAt"` (usado
tanto pra achar o último elo quanto pra verificar a cadeia) passa a
discordar da ordem real de encadeamento.

Fix (migration `20261209150000`): troca pra `clock_timestamp()` (lê o
horário real NO INSTANTE em que é chamada, não o congelado da transação),
lido DENTRO do `BEGIN`, DEPOIS do `pg_advisory_xact_lock` — com o lock
garantindo exclusão mútua nesse ponto, `clock_timestamp()` fica
monotonicamente crescente na ordem real de encadeamento.

**Verificado**: depois do fix 2.3, limpos os dados de teste pré-fix (só
dados de teste locais, nunca produção — `LogAuditoria` do Supabase
continua vazia) e rodados os e2e de novo — `verificarCadeia` sobre as 155
linhas geradas por tráfego HTTP real e concorrente devolveu `integra:
true`.

## 3. Escopo de auditoria implementado (vs. design-backend.md seção 6)

A seção 6 do design original propunha um interceptor NestJS global
("gravação via interceptor, não espalhada manualmente em cada service").
Na prática, **optou-se por chamadas explícitas** em cada service, no ponto
exato da mutação de negócio, dentro da MESMA transação — decisão
pragmática desta etapa (não re-perguntada ao usuário; a alternativa de um
interceptor genérico exigiria inferir `entidade`/`acao`/`dadosDepois` de
rotas que fazem múltiplas mutações numa única chamada, como `LotesService
.fechar`, que também cria N `Pagamento`).

Pontos instrumentados (`AuditoriaService.registrar(tx, ...)`, sempre na
mesma transação da mutação — rollback da mutação ⇒ sem linha de
auditoria):

- `LotesService`: `confirmar`, `recusar`, `fechar`, `despachar`,
  `entregar`, `marcarNaoDespachado` (todas as transições de `Lote`).
- `AdesaoService.aderir` (criação de `PedidoLote`).
- `CasamentoService` (criação de `Lote` `CANDIDATO`, `atorId: null` — job
  automático, roda via `@Cron` ou disparo manual do admin, nunca via uma
  identidade de usuário específica).
- `AuthService`: `login`, `refresh` (sucesso), `refresh` reusado/revogado
  (via `revogarFamiliaIndependente`), `logout`. **Fora do escopo**, por
  decisão da seção 6 original: `cadastrarComprador`/`cadastrarFornecedor`
  (dado cadastral, não financeiro/de estado).

`confirmar`/`recusar` (rodam na transação por-requisição, role
`app_fornecedor`) e `aderir` (role `app_comprador`) fazem `SET LOCAL ROLE
app_service` só pra esta chamada, DEPOIS da mutação de negócio já ter
rodado sob a RLS normal do papel original — `app_fornecedor`/
`app_comprador` nunca ganham `EXECUTE` em `fn_registrar_auditoria`
diretamente (manteria a função exposta a qualquer bug/injeção que rode
como esses papéis, permitindo forjar linhas de auditoria arbitrárias
atribuídas a outro usuário).

## 4. Endpoint de verificação

`GET /admin/auditoria/verificar` (`app_admin`) — `AuditoriaService
.verificarCadeia` recalcula a cadeia inteira a partir do genesis (64
zeros) e devolve `{ totalLinhas, integra, primeiraQuebraId, detalhe }`.
