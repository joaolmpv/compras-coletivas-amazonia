# Deploy pra defesa — backend no Render, frontend no Vercel

> **Status real nesta data**: configuração do repositório pronta (`render.yaml`,
> variáveis de ambiente confirmadas, código verificado compatível). **Nenhum deploy
> foi executado ainda** — abrir conta/serviço no Render e no Vercel exige login
> numa conta sua (GitHub, e-mail), que esta sessão não tem como fazer. Este
> documento é o passo a passo pra você executar (10-15 min), e a seção final lista
> exatamente o que eu faço depois que você me der as duas URLs.

## Arquitetura do deploy

```
Vercel (frontend, Next.js)  --server-side-->  Render (backend, NestJS)  -->  Supabase (Postgres)
     o único domínio que                            Web Service grátis         já configurado,
     o navegador acessa                              (dorme after idle)        connection_limit=5
```

O navegador **nunca** fala com o Render direto — todo acesso à API passa pelas
Server Actions/Route Handlers do Next.js (padrão "backend for frontend" já
existente, ver `apps/frontend/README.md`). Por isso não precisa configurar CORS no
backend — ele não é acessado por nenhum outro origin.

## Pré-requisito

Você já tem o Supabase configurado (`DATABASE_URL`/`DIRECT_URL` no seu
`apps/backend/.env` local, `connection_limit=5`) — são os MESMOS valores que vão
pro Render, não crie um banco novo.

**Node 22** nos dois ambientes (13/12/2026: subido de 20 pra 22 porque a Vercel
descontinuou a 20 nas configurações de projeto — só oferece 22, 24 ou 26 hoje).
`apps/backend/package.json` e `apps/frontend/package.json` já fixam
`"engines": {"node": "22.x"}`, e `render.yaml` já declara `NODE_VERSION=22` — não
precisa configurar nada a mais pra isso no dashboard do Render. No Vercel, confirme
que o projeto está em Node 22.x nas configurações (Settings → General → Node.js
Version) — já é o que você ajustou.

---

## Passo 1 — Backend no Render

### 1a. Criar o serviço

Este repositório já tem [`render.yaml`](../render.yaml) na raiz (Render chama isso
de "Blueprint"). No [dashboard do Render](https://dashboard.render.com):

1. **New** → **Blueprint**
2. Conecte a conta do GitHub (se ainda não conectou) e selecione o repositório
   `joaolmpv/compras-coletivas-amazonia`
3. Render detecta o `render.yaml` sozinho e mostra o serviço
   `compras-coletivas-backend` pra confirmar — clique **Apply**

Se preferir não usar Blueprint (criar manualmente): **New** → **Web Service** →
conecte o repo → **Root Directory**: `apps/backend` → **Runtime**: Node →
**Build Command**: `npm install && npx prisma generate && npx prisma migrate deploy && npm run build`
→ **Start Command**: `npm run start:prod` → **Plan**: Free.

### 1b. Variáveis de ambiente

O `render.yaml` já declara os nomes — ele só NÃO grava os valores secretos (fica
pedindo no dashboard, de propósito, pra nunca ficar num arquivo versionado). Preencha
estes 3 manualmente na tela do serviço (**Environment**), com os MESMOS valores que
já estão no seu `.env` local:

| Variável | De onde vem |
|---|---|
| `DATABASE_URL` | seu `apps/backend/.env` (Supabase, pooler 6543, `connection_limit=5`) |
| `DIRECT_URL` | seu `apps/backend/.env` (Supabase, porta 5432) |
| `JWT_SECRET` | seu `apps/backend/.env` |

As demais (`JWT_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`, `THROTTLE_*`, `NODE_VERSION`)
já vêm com valor no `render.yaml` — não precisa tocar, a não ser que queira mudar
algum limite de rate limiting pra demo.

**Não crie** `SEED_API_URL` nem `HF_API_TOKEN`/`GOOGLE_CLOUD_*`/`SUPABASE_PUBLISHABLE_KEY`
no Render — nenhum código do serviço em runtime lê essas variáveis (`SEED_API_URL`
é só pro script `seed:demo`, rodado da sua máquina contra a URL do Render depois;
as outras são vestigiais, ver `apps/backend/README.md`).

### 1c. Depois do primeiro deploy

- Render dá uma URL pública (`https://compras-coletivas-backend.onrender.com` ou
  parecido) — é essa URL que vai no `NEXT_PUBLIC_API_URL` do Vercel (passo 2).
- `buildCommand` já roda `prisma migrate deploy` — confirme no log de build que
  apareceu `All migrations have been successfully applied` (ou `No pending
  migrations`, se já estava tudo aplicado).
- **Plano Free do Render dorme depois de inatividade** e demora ~30-60s pra
  "acordar" na primeira requisição depois disso — acorde o serviço (um `curl` ou
  abrir a URL no navegador) uns 5 minutos antes de começar a defesa.

---

## Passo 2 — Frontend no Vercel

1. [dashboard do Vercel](https://vercel.com/new) → **Import Project** → selecione
   o mesmo repositório
2. **Root Directory**: clique em "Edit" e escolha `apps/frontend` (obrigatório —
   é um monorepo, o Vercel precisa saber que o Next.js mora ali, não na raiz)
3. Framework Preset: Next.js (detectado automaticamente depois do passo 2)
4. **Environment Variables**: adicione `NEXT_PUBLIC_API_URL` = a URL do Render do
   passo 1 (ex: `https://compras-coletivas-backend.onrender.com`, **sem** barra no
   final)
5. **Deploy**

Não precisa de `vercel.json` — é uma app Next.js padrão, o Vercel detecta build e
output sozinho a partir do Root Directory.

### SSE (E7) em serverless — limitação conhecida, já tratada no código

As rotas `/api/eventos/lotes/{comprador,fornecedor}` (proxy do SSE) agora declaram
`export const maxDuration = 60` — o máximo permitido pra função Node no plano Hobby
do Vercel. Isso significa que a conexão SSE é cortada e reaberta a cada ~60s em
produção (não fica aberta indefinidamente como no Render/local) — **isso é
esperado, não é bug**: o `EventSource` do navegador reconecta sozinho, e
`notificacoes-lote.tsx` zera o contador de falha a cada reconexão bem-sucedida (só
avisa "sessão expirada" depois de falhas SEGUIDAS sem nenhuma reconexão). Na prática,
as notificações continuam chegando, só com um corte breve e invisível a cada minuto.

---

## Passo 3 — Verificação ponta-a-ponta (depois que as duas URLs existirem)

**Isto eu faço daqui, depois que você me der as duas URLs** (não preciso de conta
nova pra isso — só preciso que os serviços já estejam no ar):

1. `curl` no backend do Render pra confirmar que está respondendo (`GET /`)
2. Rodar `npm run seed:demo` da minha sessão, com `SEED_API_URL` apontando pra URL
   do Render — os passos de Prisma direto do script continuam usando o
   `DATABASE_URL`/`DIRECT_URL` do Supabase que já tenho
3. Confirmar `GET /admin/auditoria/verificar` no backend do Render retornando
   `integra: true`
4. `curl`/verificação estrutural no frontend do Vercel (sem navegador — mesma
   limitação de sempre, ver `docs/verificacao-visual-parte4.md`), confirmando que
   as páginas carregam e redirecionam corretamente pra `/login` quando sem sessão

## Passo 4 — Atualizar a documentação com as URLs reais

Depois do passo 3 confirmado, atualizo `docs/roteiro-demo.md` (credenciais e
passo a passo já valem pra produção, só troca a URL base) e
`docs/estado-final.md` com as duas URLs finais e os números reais da verificação.

---

## O que NÃO está automatizado aqui

- Criar a conta/projeto no Render e no Vercel — exige login numa conta sua
  (GitHub/e-mail), que esta sessão não tem acesso a fazer por você.
- Se preferir que eu dirija isso via CLI (`render`/`vercel`) em vez de você clicar
  no dashboard, preciso de um token de API seu pra cada serviço (exportado como
  variável de ambiente nesta sessão) — nenhum dos dois CLIs está instalado nem
  autenticado aqui agora.
