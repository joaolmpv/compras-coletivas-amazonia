# Roteiro de demonstração (pra ensaiar a defesa)

Passo a passo pra demonstrar a plataforma ao vivo. Cobre o caminho que o CLAUDE.md
prioriza: cadastro, descoberta de lote, adesão, rateio transparente, fechamento,
avaliação e reputação.

**Antes de tudo**, popule o ambiente com dados determinísticos (ver
[`../apps/backend/README.md`](../apps/backend/README.md#seed-de-demonstração)):

```bash
cd apps/backend
npm run start:dev &                 # backend tem que estar rodando
SEED_API_URL=http://localhost:3000 npm run seed:demo
```

O script imprime no terminal as credenciais e os IDs dos 6 lotes criados (um por
estado). **Anote esses IDs antes de começar** — eles mudam a cada execução do seed
(não são fixos como as credenciais). Se o seed já rodou antes, rodar de novo é seguro
(limpa e recria do zero).

## Honestidade sobre o que é clicável na interface

A máquina de estados completa do `Lote` é: `CANDIDATO → ABERTO → FECHADO →
DESPACHADO → ENTREGUE` (ou `FECHADO → CANCELADO`, se o fornecedor não despachar).
**Nem toda transição tem botão na interface:**

| Transição | Quem aciona | Tem tela? |
|---|---|---|
| criação do `CANDIDATO` (job de casamento) | `@Cron` automático (1x/hora) ou `POST /admin/casamento/executar` | **Não** — só via API/seed |
| `CANDIDATO → ABERTO` / `CANCELADO` (confirmar/recusar) | Fornecedor | **Sim** — `/fornecedor/lotes` |
| adesão do comprador (`PedidoLote`) | Comprador | **Sim** — `/lotes` → `/lotes/[id]` |
| `ABERTO → FECHADO`, `FECHADO → DESPACHADO`, `DESPACHADO → ENTREGUE`, `FECHADO → CANCELADO` (não despachou) | Fornecedor (API) | **Não** — só via API/seed. Ver nota abaixo |
| avaliação pós-entrega | Comprador | **Sim** — `/pedidos/[id]/avaliar` (só aparece se o pedido estiver elegível) |

Isso **não é um bug** — é o escopo real construído até agora (F3 implementou a
máquina de estados simulada no backend porque nada no sistema levava um lote a
`ENTREGUE`/`CANCELADO`, pré-requisito pra liberar avaliação; nenhuma tela de
"despachar"/"entregar" foi pedida além disso). Pra demonstração, use o seed pra
deixar lotes já em `FECHADO`/`DESPACHADO`/`ENTREGUE`/`CANCELADO` prontos pra mostrar
na tela (breakdown, avaliação, perfil do fornecedor), e narre a transição em si como
parte da arquitetura (pode mostrar o `curl`/log do seed rodando, se quiser) — sem
fingir que há um botão que não existe.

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

- Tela: `/lotes` (logado como comprador)
- Resultado esperado: o lote no estado `ABERTO` aparece na lista. Pra mostrar a
  notificação em tempo real (E7): com a tela aberta, dispare noutra aba/terminal
  `POST /admin/casamento/executar` (login como admin) — se houver uma nova intenção
  casando, um toast aparece sem recarregar a página. Alternativa mais simples: abra
  `/lotes` em duas abas (dois compradores) e mostre que cada um só recebe evento do
  que lhe pertence (isolamento por identidade, testado em
  `test/eventos-sse.e2e-spec.ts`)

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
- Resultado esperado: o lote `CANDIDATO` do seed aparece com botões de confirmar/
  recusar. Confirmar o lote → ele some da lista de `CANDIDATO` e os compradores com
  intenção casada recebem o evento SSE "lote abriu" (mesmo mecanismo do passo 4)

### 7. Fechamento, despacho e entrega (já materializados pelo seed)

- Tela: `/lotes/[id]` com o ID `FECHADO`, `DESPACHADO` ou `ENTREGUE` anotado do seed
- Resultado esperado: o breakdown mostra `totalCost`/`costShare` já calculados
  (nascem no fechamento) e o status de pagamento (`RETIDO` → `LIBERADO` quando
  `ENTREGUE`). Narre que essas transições rodam como `app_service` numa transação
  que reusa a conexão da requisição (achado real de deadlock sob
  `connection_limit=1` do Supabase, corrigido — ver `docs/estado-final.md`)

### 8. Avaliação pós-entrega e reputação

- Login como o comprador que aderiu ao lote `ENTREGUE` (o seed já faz essa adesão)
- Tela: `/pedidos` → "Avaliar" (só aparece se ainda não avaliado) ou `/pedidos/[id]/avaliar`
- Se o pedido do seed já foi avaliado (o próprio script faz isso, pra alimentar a
  reputação), mostre em vez disso o resultado: `/fornecedores/[id]` com o índice de
  reputação (OE4) e o histórico de avaliações públicas

### 9. Painel admin (lista + auditoria)

- Login como `admin.demo@example.com`
- Tela: `/admin`
- Resultado esperado: lista de todos os lotes (sem anonimização, D-E) com
  fornecedor + reputação; lista de fornecedores; botão "verificar auditoria" mostra
  `totalLinhas`, `integra: true` e `primeiraQuebraId: null` — prova de que a cadeia
  de hash (E6) está íntegra depois de toda a demonstração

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
