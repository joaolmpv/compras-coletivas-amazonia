# Frontend — Compra Coletiva B2B (Next.js)

Interface da plataforma de compra coletiva B2B (TCC2, UFJ). Next.js 16 (App Router),
SSR. **Antes de escrever qualquer código aqui, leia [`AGENTS.md`](./AGENTS.md)** — o
scaffold já está na versão 16 (não 14), com mudanças que quebram padrões comuns de
treinamento (`cookies()`/`params`/`searchParams` assíncronos, "Middleware" renomeado
pra "Proxy").

## Pré-requisitos

- Node.js 20+
- O [backend](../backend/README.md) rodando (local ou apontando pro Supabase) — este
  app não funciona isolado, todas as páginas que mostram dado real dependem da API

## Instalação

```bash
npm install
```

## Variáveis de ambiente

```bash
cp .env.example .env.local
```

| Variável | Pra quê |
|---|---|
| `NEXT_PUBLIC_API_URL` | URL do backend NestJS. Apesar do prefixo `NEXT_PUBLIC_` (convenção do Next.js), só é lida do lado do servidor hoje (Server Actions, Route Handlers) — nenhum componente client a usa. Default esperado: `http://localhost:3000` |

Não há mais variáveis — o JWT nunca é passado por variável de ambiente nem chega ao
navegador (ver padrão "backend for frontend" abaixo).

## Rodando

```bash
npm run dev     # localhost:3001 (next dev -p 3001 -- o backend fica em :3000)
```

## Arquitetura: backend for frontend (BFF)

Toda chamada à API do NestJS acontece **do lado do servidor** — Server Actions
(`lib/*.ts` com `"use server"`) ou Route Handlers (`app/api/**/route.ts`), nunca
diretamente de um componente client. `accessToken`/`refreshToken` ficam em cookies
`httpOnly` (mesmo TTL do backend: 15min/7d) — o navegador **nunca** vê o JWT bruto.
Estado "logado como X" na navbar vem de decodificar (não verificar — a verificação de
verdade é no backend) o payload do próprio cookie.

### SSE (notificação de status de lote, E7)

A API nativa `EventSource` do navegador não aceita headers customizados, e o JWT
nunca sai do servidor — por isso a conexão SSE não abre direto contra o NestJS.
`app/api/eventos/lotes/{comprador,fornecedor}/route.ts` funciona como **proxy**: lê o
cookie no servidor, chama o backend com `Authorization: Bearer`, e devolve o
`Response.body` de volta pro navegador como stream de verdade (sem buffer) —
`lib/eventos-proxy.ts` concentra essa lógica. `components/eventos/notificacoes-lote.tsx`
consome isso com um `EventSource` normal (same-origin, sem header customizado) e
confia na reconexão automática nativa do `EventSource` (não reimplementada).

> **Caveat de infraestrutura:** esse proxy depende de um runtime Node de verdade
> capaz de manter uma conexão HTTP aberta por tempo indefinido. Numa função
> serverless com timeout curto (ex: Vercel no plano hobby), a conexão SSE seria
> cortada — funciona em desenvolvimento local e em qualquer hospedagem com runtime
> Node persistente (self-hosted, container).

## Testes e verificação

```bash
npm run lint
npx tsc --noEmit
npm run build
```

Não há suíte de testes automatizados neste app (Jest/Playwright) — a verificação
desta etapa foi feita via `next build` + lint + `tsc --noEmit` limpos, mais
verificação manual contra um backend real (sem navegador automatizado disponível
nesta sessão de desenvolvimento). Teste manualmente no navegador antes de considerar
uma mudança visual concluída.

## Estrutura

```
src/
  app/
    (rotas)/                      # file-based routing do App Router
    admin/                         # painel admin -- so papel ADMIN (exigirSessao)
    api/eventos/lotes/...          # Route Handlers -- proxy do SSE (ver acima)
    loading.tsx / error.tsx / not-found.tsx   # boundaries de nivel raiz
  components/
    admin/, eventos/, layout/, lotes/, pedidos/, ...
  lib/
    api.ts                         # fetchApi -- cliente HTTP generico do backend
    auth/session.ts                 # cookies httpOnly, exigirSessao(papeis)
    eventos-proxy.ts                # proxy do SSE (server-only)
    *.ts                            # um arquivo de Server Actions por dominio
                                     # (lotes, intencoes, disponibilidades, admin, ...)
```

## Backend relacionado

Veja [`../backend/README.md`](../backend/README.md) pra rodar a API, aplicar
migrations e popular dados de demonstração. Passo a passo de uma demonstração
completa (contas, telas, resultado esperado): [`../../docs/roteiro-demo.md`](../../docs/roteiro-demo.md).
