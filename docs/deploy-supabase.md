# D1 — Deploy no Supabase: runbook e achados reais (09/12/2026)

> Checklist reproduzível pra deployar este backend num projeto Supabase
> **novo** (nunca o mesmo projeto de testes da E1). Todos os itens abaixo
> foram encontrados e corrigidos de verdade durante o primeiro deploy —
> nada aqui é hipotético.

## 0. Pré-requisitos

- Projeto Supabase novo criado (dashboard → New Project).
- `DATABASE_URL`/`DIRECT_URL` do projeto (Settings → Database → Connection string).
- **Importante**: `npx prisma migrate deploy` precisa da porta **5432**
  (conexão direta/sessão) — não funciona pela 6543 (pooler em modo
  transação): trava, porque esse modo não suporta os advisory locks que o
  Prisma Migrate usa para a própria trava de migração. Rode `migrate
  deploy` de um ambiente que alcance a 5432 (confirmado: um sandbox com
  firewall de saída pode bloquear 5432 e permitir 6543 — não é sinal de
  problema no Supabase, é bloqueio de rede do próprio ambiente).

## 1. `.env`

```bash
DATABASE_URL="postgresql://app_backend.<ref>:<SENHA_APP_BACKEND>@aws-0-<regiao>.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=5"
DIRECT_URL="postgresql://postgres.<ref>:<SENHA_POSTGRES>@aws-0-<regiao>.pooler.supabase.com:5432/postgres"
```

**`connection_limit=5`, não mais `1`** (subido na PARTE 4, 12/12/2026):
o valor original (`1`) causou um deadlock real de transação — um fluxo
que reusa a transação por-requisição (`CasamentoService`,
`LotesService.fechar/despachar/entregar/marcarNaoDespachado`) mais um que
abre uma transação PRÓPRIA independente (`AuthService.revogarFamiliaIndependente`)
podem, juntos, precisar de mais de uma conexão simultânea — com
`connection_limit=1` isso é garantidamente impossível sem deadlock. Com
`5` sobra conexão pra esse caso específico, sem abrir mão do
"pooler-safe" original (ainda bem abaixo do limite de conexões do plano
gratuito do Supabase) — verificado com o seed de demonstração completo e
o teste dedicado de `revogarFamiliaIndependente`, ambos sem erro. **Não
verificado sob concorrência adversarial real** (muitas requisições HTTP
simultâneas de atores diferentes): o e2e de concorrência do rateio
continua falhando contra o Supabase mesmo em `connection_limit=10`, por
esgotamento do pool sob 9 requisições simultâneas — não é o cenário da
demonstração, mas é uma limitação real documentada, não escondida. Ver
`docs/estado-final.md` ("PARTE 4") pro achado completo.

**Achado real — `DATABASE_URL` nunca deve usar o usuário `postgres`.** No
Supabase, `postgres` tem `BYPASSRLS` por padrão (confirmado via `\du` —
"Contornar RLS"). Se a app rodasse em runtime autenticada como
`postgres`, qualquer rota que por bug esquecesse o `SET LOCAL ROLE`
bypassaria RLS inteiramente em vez de dar `permission denied` — perde-se
o fail-closed que é a base do design deste projeto (`app_backend` não
tem GRANT nenhum até `SET LOCAL ROLE`, confirmado: `SELECT * FROM
"PedidoLote"` sem SET ROLE dá `permission denied for table PedidoLote`,
exatamente como local). `DIRECT_URL` continua como `postgres` — só quem
roda migrations usa, nunca a app em runtime.

A senha de `app_backend` é definida via `ALTER ROLE app_backend PASSWORD
...` (mesmo mecanismo do `scripts/provision-roles.sh` local) — roda bem
pela 6543, é uma instrução única sem lock de sessão. O usuário do pooler
pra um role que não é `postgres` segue o mesmo formato: `<role>.<ref>`.

## 2. `npx prisma migrate deploy`

Roda do terminal que alcança a porta 5432. Nesta primeira execução, 2
erros de privilégio apareceram e precisaram de correção manual no SQL
Editor do Supabase **antes** das migrations passarem:

1. **GRANT dos roles `app_*` ao usuário `postgres`** — sem isso, `postgres`
   (quem roda a migration) não consegue `SET ROLE`/`GRANT ... TO` alguns
   dos roles que as próprias migrations criam e manipulam.
2. **`GRANT CREATE ON SCHEMA public TO app_definer`** — necessário
   temporariamente pra uma das migrations que cria função `SECURITY
   DEFINER` de propriedade de `app_definer`; revogado depois (`app_definer`
   não precisa de `CREATE` permanente — é só dono de função, nunca cria
   nada em runtime).

*(Se isto se repetir num projeto Supabase futuro, aplique as 2 correções
acima no SQL Editor **antes** de rodar `migrate deploy`, não depois.)*

## 3. Achados pós-deploy (verificados e corrigidos em 09/12/2026)

### 3.1 — `anon`/`authenticated` com GRANT nas tabelas (Data API)

Toda tabela criada pelas migrations (rodando como `postgres`) ganhou
automaticamente `REFERENCES`/`TRIGGER`/`TRUNCATE` para os roles `anon` e
`authenticated` do Supabase — origem: `ALTER DEFAULT PRIVILEGES FOR ROLE
postgres IN SCHEMA public`, que o próprio Supabase já configura na
criação do projeto (confirmado via `pg_default_acl` — não é algo que
este repositório definiu). Este backend **nunca usa a Data API do
Supabase** (nenhum `@supabase/supabase-js`, nenhuma leitura de
`SUPABASE_*` no código — só a conexão Postgres direta via Prisma) — então
isso é pura superfície de exposição desnecessária.

**Corrigido** na migration `20261209100000_revoke_anon_authenticated_supabase`
(condicional — só age se os roles `anon`/`authenticated` existirem, pra
não quebrar o ambiente local): revoga o que já foi concedido nas tabelas
existentes **e** a regra de ACL padrão (sem isso, a próxima migration que
criar uma tabela nova reintroduziria o mesmo problema).

### 3.2 — RLS habilitada sem política em `Usuario`/`SessaoRefreshToken`/`LogAuditoria`

Achado pelo próprio `test:rls` — caso "app_auth lê Usuario" falhou contra
o Supabase (passava local). Causa: estas 3 tabelas apareceram com RLS
**habilitada** no Supabase (`rls_habilitada=t` em `pg_class`) sem
**nenhuma política** (`pg_policy` vazio pra elas) — e nenhuma migration
deste repositório jamais fez `ENABLE ROW LEVEL SECURITY` nelas
(confirmado por grep). RLS habilitada + zero políticas bloqueia tudo pra
quem não é o *owner* da tabela — `app_auth` (que acessa `Usuario` só por
GRANT, de propósito, porque roda *antes* de qualquer identidade de
sessão existir — login/cadastro) ficou vendo 0 linhas, quebrando login de
verdade.

Suspeita: ação automática do próprio Supabase (dashboard ou
provisionamento do projeto) — não foi este repositório. O desenho
original destas 3 tabelas sempre foi "sem RLS, só GRANT (+ trigger de
imutabilidade pra `LogAuditoria`)" — nunca tiveram `ENABLE`/`FORCE` em
nenhum momento da história do projeto.

**Corrigido** na migration `20261209110000_disable_rls_usuario_sessao_logauditoria`
— restaura o desenho original explicitamente (idempotente, sem erro se
RLS já estiver desabilitada, como é o caso local).

### 3.3 — Cuidado com `SET ROLE` (sem `LOCAL`) atrás do pooler em modo transação

Achado ao investigar o item 3.2: um `SET ROLE app_auth;` solto (sem
`LOCAL`, sem transação explícita) numa conexão psql **vazou** para
chamadas seguintes feitas por invocações *diferentes* do `psql` através
do pooler 6543 — o Supavisor (pooler do Supabase) reaproveita a mesma
conexão de backend entre clientes sem resetar `ROLE` se o cliente não
fizer isso explicitamente. Resultado: comandos que deveriam rodar como
`postgres` rodaram como `app_auth` e falharam com `permission denied`/
`must be owner`.

**Regra pra qualquer trabalho administrativo ad-hoc via pooler**: nunca
usar `SET ROLE` solto. Sempre `SET LOCAL ROLE` dentro de uma transação
explícita (`BEGIN ... COMMIT`/`ROLLBACK`) — isso é escopo de transação
de verdade, garantido pelo próprio Postgres independente do pooler — ou,
na dúvida, prefixar o comando com `RESET ROLE;`.

## 4. Verificação (test:rls contra o Supabase)

```bash
# rls-isolation.sql (roda como postgres, SET ROLE interno, ROLLBACK no final)
psql "$DIRECT_URL_OU_POOLER" -v ON_ERROR_STOP=1 -f prisma/tests/rls-isolation.sql

# rls-app-backend.sql (conexao REAL como app_backend -- enforcement de membership)
psql "postgresql://app_backend.<ref>:<senha>@aws-0-<regiao>.pooler.supabase.com:6543/postgres" \
  -v ON_ERROR_STOP=1 -f prisma/tests/rls-app-backend.sql
```

Resultado em 09/12/2026: **94/94 casos passando** em `rls-isolation.sql`
+ todos os casos de `rls-app-backend.sql` — mesmos números do ambiente
local, confirmando que as 2 migrations de correção (3.1 e 3.2) resolveram
os achados sem introduzir regressão.

## 5. Uso das chaves do Supabase

`SUPABASE_URL`/`SUPABASE_PUBLISHABLE_KEY`/`SUPABASE_SECRET_KEY` foram
gravadas no `.env` a pedido, mas **o código não usa nenhuma delas hoje**
— nenhum `@supabase/supabase-js` instalado, nenhuma leitura de
`SUPABASE_*` em `src/`. Toda a persistência passa por `DATABASE_URL`/
`DIRECT_URL` (conexão Postgres direta via Prisma). A `SUPABASE_SECRET_KEY`
nunca deve ir pro frontend nem pro git — só existe no `.env` do backend,
que está no `.gitignore`.

## 6. Seeds — nunca em produção

`npm run oe4:seed`/`oe4:correlacao` (OE4) e qualquer seed do OE1 **nunca**
devem rodar contra o Supabase de produção — são dados simulados pra
experimento, não dados reais do sistema.
