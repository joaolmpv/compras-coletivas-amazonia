# Roteiro de demonstração (pra ensaiar a defesa)

Passo a passo pra demonstrar a plataforma ao vivo. Cobre o caminho que o CLAUDE.md
prioriza: cadastro, descoberta de lote, adesão, rateio transparente, fechamento,
avaliação e reputação.

## URLs da defesa (hospedado, 13/12/2026)

| | URL |
|---|---|
| Frontend (Vercel) | https://compras-coletivas-amazonia.vercel.app |
| Backend (Render) | https://compras-coletivas-backend.onrender.com |

Use o frontend durante a demonstração — é a única URL que a banca precisa ver. A
URL do backend só serve pra conferir diretamente (`curl`) se algo parecer errado na
tela. **Plano Free do Render dorme após inatividade** (~30-60s pra "acordar" na
primeira requisição) — acesse qualquer página do frontend uns 5 minutos antes de
começar pra garantir que o backend já esteja desperto. Detalhes completos do deploy:
[`deploy-render-vercel.md`](./deploy-render-vercel.md).

**Antes da demonstração**, já populei o ambiente hospedado com os dados
determinísticos abaixo — não precisa rodar o seed de novo, a menos que queira
dados frescos (as credenciais continuam as mesmas; os IDs dos lotes mudam a cada
execução). Se precisar rodar de novo (da sua máquina, contra o Render):

```bash
cd apps/backend
SEED_API_URL=https://compras-coletivas-backend.onrender.com npm run seed:demo
```

(precisa de `DATABASE_URL`/`DIRECT_URL` do Supabase no seu `.env` local, mesmos
valores de produção — o script faz algumas operações via Prisma direto, ver
`apps/backend/README.md`)

## O que é clicável na interface (PARTE 4)

A máquina de estados completa do `Lote` é: `CANDIDATO → ABERTO → FECHADO →
DESPACHADO → ENTREGUE` (ou `FECHADO → CANCELADO`, se o fornecedor não despachar).
Toda transição agora tem botão na interface:

| Transição | Quem aciona | Tela |
|---|---|---|
| criação do `CANDIDATO` (job de casamento) | Admin (manual) ou `@Cron` (1x/hora, automático) | `/admin` — "Executar agora" |
| `CANDIDATO → ABERTO` / `CANCELADO` (confirmar/recusar) | Fornecedor | `/fornecedor/lotes` (lista) ou `/fornecedor/lotes/[id]` |
| adesão do comprador (`PedidoLote`) | Comprador | `/lotes` → `/lotes/[id]` |
| `ABERTO → FECHADO` (fechar) | Fornecedor | `/fornecedor/lotes/[id]` |
| `FECHADO → DESPACHADO` (despachar) / `FECHADO → CANCELADO` (marcar não despachado) | Fornecedor | `/fornecedor/lotes/[id]` |
| `DESPACHADO → ENTREGUE` (confirmar entrega) | Fornecedor | `/fornecedor/lotes/[id]` |
| avaliação pós-entrega | Comprador | `/pedidos/[id]/avaliar` (só aparece se o pedido estiver elegível) |

Cada botão de transição (fechar/despachar/entregar/marcar não despachado/
confirmar/recusar) mostra o resultado de duas formas: um erro inline (inclusive
`429` de rate limiting) se a ação falhar, sem navegar; ou, em caso de sucesso, a
própria página de detalhe do lote recarrega com o status novo — ela sempre busca o
lote fresco do backend, então "mostrar o estado resultante" é só o `<h1>`/badge de
status já estar atualizado. O SSE (E7) dispara em paralelo, pelo mesmo mecanismo de
sempre — quem estiver com `/lotes` ou `/fornecedor/lotes` aberto noutra aba recebe o
toast de mudança de status independente de quem clicou o botão.

## Contas (todas com senha `DemoTcc2026!`, claramente fictícias)

| Papel | E-mail |
|---|---|
| Admin | `admin.demo@example.com` |
| Comprador 1/2/3 | `comprador1.demo@example.com`, `comprador2.demo@example.com`, `comprador3.demo@example.com` |
| Fornecedor 1/2 | `fornecedor1.demo@example.com`, `fornecedor2.demo@example.com` |

## Passo a passo

### 1. Cadastro (ao vivo, não precisa usar uma conta do seed)

- Tela: `/registro`
- Ação: criar uma conta nova (comprador ou fornecedor), toggle no formulário
- Resultado esperado: redireciona pra tela principal já autenticado (cookie httpOnly
  setado — mostre que não há token nenhum visível no DevTools, só o cookie)

### 2. Login com uma conta do seed

- Tela: `/login`
- Ação: entrar como `comprador1.demo@example.com`
- Resultado esperado: navbar mostra o papel logado; rota ativa fica destacada

### 3. Catálogo público

- Tela: `/` (não precisa estar logado)
- Resultado esperado: produtos de demonstração listados (nomeados por estado, ex:
  "DEMO Farinha (aberto)"), paginação funcionando

### 4. Descoberta de lote `ABERTO` + notificação (SSE)

- Tela: `/lotes` (logado como comprador), aberta numa aba
- Ação: noutra aba, logado como admin, vá em `/admin` e clique "Executar agora" (job
  de casamento) — se houver intenção e disponibilidade suficientes, cria um `Lote`
  `CANDIDATO` novo (mostra a contagem na própria tela: lotes criados / descartados
  por capacidade)
- Resultado esperado: o lote `ABERTO` do seed já aparece normalmente na lista de
  `/lotes`. Pra ver o SSE de verdade: depois do fornecedor confirmar um `CANDIDATO`
  (passo 6), a aba do comprador aberta em `/lotes` recebe um toast "lote abriu" sem
  recarregar — teste isolamento abrindo `/lotes` em duas abas (dois compradores
  diferentes) e confirmando que cada um só recebe evento do que lhe pertence
  (testado em `test/eventos-sse.e2e-spec.ts`)

### 5. Adesão + rateio transparente

- Tela: `/lotes/[id]` (o ID `ABERTO` anotado do seed)
- Ação: aderir ao lote
- Resultado esperado: `PedidoLote` criado; breakdown de rateio mostra a própria linha
  identificada e as demais anonimizadas (D-E/`fn_breakdown_lote`) — este é o ponto do
  OE3 (2 de 3 usuários devem reproduzir o cálculo sem ajuda: custo total do hub ÷
  volume de cada comprador)

### 6. Lado do fornecedor — confirmar um `CANDIDATO`

- Login como `fornecedor1.demo@example.com`
- Tela: `/fornecedor/lotes`
- Ação: no lote `CANDIDATO`, clique "Confirmar" (ou "Recusar", pra ver o caminho de
  cancelamento)
- Resultado esperado: o lote some da lista de `CANDIDATO` e passa pro status novo
  (`ABERTO`, se confirmado); os compradores com intenção casada recebem o evento SSE
  "lote abriu" (mesmo mecanismo do passo 4)

### 7. Fechamento, despacho e entrega — ao vivo

- Tela: `/fornecedor/lotes/[id]` — comece pelo lote `ABERTO` do seed (ou pelo que o
  comprador aderiu no passo 5)
- Ação 1: clique "Fechar lote" (`ABERTO → FECHADO`) — a própria tela mostra o status
  novo e o `totalCost` calculado (nasce no fechamento)
- Ação 2: clique "Despachar" (`FECHADO → DESPACHADO`) — ou "Marcar não despachado"
  pra mostrar o caminho de cancelamento que ainda libera avaliação
  (`FORNECEDOR_NAO_DESPACHOU`)
- Ação 3: clique "Confirmar entrega" (`DESPACHADO → ENTREGUE`) — o pagamento muda de
  `RETIDO` pra `LIBERADO` e o repasse do fornecedor é criado
- Pra não repetir o fluxo todo na defesa, os lotes `FECHADO`/`DESPACHADO`/`ENTREGUE`
  já vêm prontos do seed — mostre o resultado final direto, e opcionalmente refaça
  **só uma** transição ao vivo (ex: o `DESPACHADO` do seed → clique "Confirmar
  entrega" e mostre o status mudando na tela)
- Narre, se quiser aprofundar: essas transições rodam como `app_service` numa
  transação que reusa a conexão da requisição (achado real de deadlock sob
  `connection_limit` baixo, corrigido — ver `docs/estado-final.md`)

### 8. Avaliação pós-entrega e reputação

- Login como o comprador que aderiu ao lote `ENTREGUE` (o seed já faz essa adesão)
- Tela: `/pedidos` → "Avaliar" (só aparece se ainda não avaliado) ou `/pedidos/[id]/avaliar`
- Se o pedido do seed já foi avaliado (o próprio script faz isso, pra alimentar a
  reputação), mostre em vez disso o resultado: `/fornecedores/[id]` com o índice de
  reputação (OE4) e o histórico de avaliações públicas

### 9. Painel admin (casamento + lista + auditoria)

- Login como `admin.demo@example.com`
- Tela: `/admin`
- Resultado esperado: botão "Executar agora" (job de casamento, ver passo 4);
  lista de todos os lotes (sem anonimização, D-E) com fornecedor + reputação; lista
  de fornecedores; botão "verificar auditoria" mostra `totalLinhas`, `integra: true`
  e `primeiraQuebraId: null` — prova de que a cadeia de hash (E6) está íntegra
  depois de toda a demonstração (inclusive as transições que você acabou de clicar
  no passo 7)

### 10. Rate limiting (429)

- Opcional, se houver tempo: tente logar errado repetidamente (>10x em 60s) com
  qualquer conta — a interface mostra "Muitas tentativas em pouco tempo" em vez de
  travar ou mostrar um erro genérico

## Se algo der errado durante o ensaio

- Lote não aparece em `/lotes`: confirme que ele está `ABERTO` (o `CANDIDATO` não
  aparece até o fornecedor confirmar — passo 6)
- `GET /admin/auditoria/verificar` retorna `integra: false`: **não** tente corrigir
  na hora — é sinal de um problema real na cadeia, pare e investigue com calma depois
- Backend contra o Supabase parece lento (alguns segundos por ação): latência medida
  do pooler, não é bug — ver nota em `apps/backend/README.md`
