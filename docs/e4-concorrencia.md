# E4 — Concorrência e integridade transacional do rateio: teste real e achado (10-11/12/2026)

> **Status: corrigido e verificado em 11/12/2026** (seção 4). As seções
> 1-3 abaixo registram o achado original tal como foi encontrado — nada
> foi reescrito ou escondido depois do fix, por transparência com a
> monografia (regra #9 do CLAUDE.md).

> Verificação pedida na fase final de consolidação (antes da defesa): até
> aqui, nenhum teste do projeto disparava requisições HTTP de verdade EM
> PARALELO contra o Postgres real para provar as defesas estruturais
> (constraint única, trigger) sob corrida de verdade — só existiam testes
> sequenciais (`lotes.e2e-spec.ts`) ou com Prisma mockado simulando o erro
> (`adesao.service.spec.ts`). Este documento registra o teste novo
> (`test/concorrencia-rateio.e2e-spec.ts`) e o resultado real da execução
> contra o banco local — nenhum número aqui foi ajustado ou escondido
> (regra #9 do CLAUDE.md: não ajustar para bater critério artificialmente
> — aqui não há "critério" a bater, é relato honesto do que a corrida
> revelou).

## 1. Caso A — adesão duplicada sob concorrência real

8 requisições HTTP `POST /lotes/:id/aderir` disparadas **simultaneamente**
(`Promise.all`) pelo **mesmo** comprador, para o **mesmo** lote.

**Hipótese**: a constraint `@@unique([loteId, compradorId])` (estrutural,
nível de banco) garante exatamente 1 sucesso mesmo sob corrida real — não
só no caminho sequencial/mockado já testado.

**Resultado (4 execuções, 100% consistente)**:

```json
{"caso":"A","N":8,"sucessos":1,"conflitos":7,"outrosStatus":[],"pedidosNoBancoParaOLote":1}
```

**Confirmado**: exatamente 1 dos 8 `POST` concorrentes recebe `201`, os
outros 7 recebem `409 COMPRADOR_JA_ADERIU`, e existe exatamente 1
`PedidoLote` no banco para aquele lote — a defesa estrutural se sustenta
sob concorrência real, não só no teste sequencial.

## 2. Caso B — adesão concorrente vs. fechamento do lote: **achado real, não corrigido nesta fase**

8 compradores **diferentes** disparam `POST /lotes/:id/aderir` e, no
**mesmo instante** (mesmo `Promise.all`), o fornecedor dispara
`POST /lotes/:id/fechar` — testando a janela de corrida entre "comprador
aderindo" e "fornecedor fechando o lote" (`LotesService.fechar`,
`src/lotes/lotes.service.ts`).

**Resultado (4 execuções)**:

| Execução | adesões aceitas (201) | fechamento | `PedidoLote` no banco | **sem `costShare` (órfãos)** | soma(`costShare`) vs. `totalCost` |
|---|---|---|---|---|---|
| 1 | 8/8 | 201 | 8 | **2** | 124,00 = 124,00 |
| 2 | 8/8 | 201 | 8 | **3** | 120,00 = 120,00 |
| 3 | 8/8 | 201 | 8 | **3** | 120,00 = 120,00 |
| 4 | 8/8 | 201 | 8 | **3** | 120,00 = 120,00 |

Em **todas** as 4 execuções, **todas** as 8 adesões são aceitas (`201` —
nenhuma rejeitada pelo trigger `fn_pedidolote_requer_lote_aberto`), o
fechamento também sucede (`201`), e a soma dos `costShare` sempre bate
exatamente com `totalCost` — **mas só para os `PedidoLote` que entraram no
cálculo**. Em toda execução, 2 a 3 dos 8 `PedidoLote` ficam com
`costShare = null` e **nenhum `Pagamento` associado**, permanentemente.

### Causa raiz

`LotesService.fechar` (migration `20261204120000`) lê `pedidosLote` **uma
única vez**, no início da própria transação:

```ts
const lote = await tx.lote.findUniqueOrThrow({
  where: { id },
  include: { hub: true, produto: true, pedidosLote: true }, // <- snapshot fixo
});
// ... totalCost e costShare calculados SO sobre este snapshot
```

O trigger `fn_pedidolote_requer_lote_aberto` (que bloqueia `aderir` depois
do lote fechar) só vê o `status` **committed** no momento em que a própria
transação de `aderir` o lê — sob `READ COMMITTED` (padrão do Postgres), se
a transação de `fechar` ainda não fez `COMMIT` do `UPDATE status =
'FECHADO'` nesse instante, o trigger ainda vê `ABERTO` e **permite** o
`INSERT` do `PedidoLote` concorrente. Esse `PedidoLote` é criado e
committado com sucesso (daí o `201` real ao cliente), mas a transação de
`fechar` **já tinha lido seu snapshot de `pedidosLote` antes disso** — o
novo registro nunca é visto, nunca recebe `costShare`, nunca gera
`Pagamento`. Como `fechar`/`despachar`/`entregar` só rodam **uma vez** por
lote, nada reprocessa esse `PedidoLote` depois — ele fica **permanentemente
órfão**: o comprador aderiu de verdade (recebeu `201`, está no banco), mas
nunca é cobrado nem aparece no rateio, no `Pagamento`, nem no `Repasse`
final do fornecedor.

### Por que isso é uma violação real de integridade transacional

- **Rateio proporcional "auditável"** (afirmação da monografia): a soma
  dos `costShare` bate com `totalCost` **apenas por exclusão** dos
  registros órfãos — não é uma garantia verdadeira de que "todo comprador
  que aderiu está no rateio".
- Não há **nenhum sinal de erro** para ninguém: o comprador recebeu `201`
  (sucesso), o fornecedor recebeu `201` no fechamento (sucesso), e o
  `LogAuditoria` (E6) registra `FECHAR` com o `totalCost` daquele
  snapshot — tudo "parece" consistente a menos que alguém compare
  `count(PedidoLote)` com `count(Pagamento)` para aquele lote.
- A janela de corrida é real e **não exige carga alta**: 8 requisições
  concorrentes já reproduzem o problema em 4 de 4 execuções.

### Escopo no momento do achado (10/12/2026)

Naquele momento, a fase era de consolidação pré-defesa ("não implemente
features novas") — o achado foi documentado e reportado, não corrigido
ali. A correção veio na parte 2 (11/12/2026), pedida explicitamente pelo
usuário — ver seção 4.

## 3. Como reproduzir (achado original, pré-fix)

```bash
cd apps/backend
DATABASE_URL="<local>" DIRECT_URL="<local>" \
  node --experimental-vm-modules ./node_modules/jest/bin/jest.js \
  --config ./test/jest-e2e.json concorrencia-rateio --verbose
```

Teste em `test/concorrencia-rateio.e2e-spec.ts` — fica no suite padrão de
e2e (`npm run test:e2e` já executa os dois casos). **No momento do achado
original**, o caso B usava `it.failing` (`expect(pedidosSemCostShare).toBe(0)`
falhava de propósito), documentando o bug sem deixar `test:e2e` vermelho.
Depois do fix (seção 4), o caso B virou `it` normal, repetindo o cenário
**50 vezes** por execução.

## 4. Causa raiz, correção e resultado (11/12/2026)

### Correção aplicada

`pg_advisory_xact_lock(hashtext(loteId))` — mesmo padrão já usado em
`fn_registrar_auditoria`/E6 (`pg_advisory_xact_lock(hashtext('log_auditoria'))`),
agora por `loteId` em vez de uma chave fixa compartilhada. **Sem
migration nova**: confirmado por teste direto contra o banco que
`pg_advisory_xact_lock` não exige nenhum `GRANT` especial — é uma função
core do Postgres com `EXECUTE` concedido a `PUBLIC` por padrão (testado
com `SET LOCAL ROLE app_comprador` sem nenhum grant adicional, funcionou).
Não foi necessário `SECURITY DEFINER` (requisito 2 do pedido — "usar
`SECURITY DEFINER` só se necessário" — aqui não foi).

Dois pontos, sempre a trava ANTES de qualquer leitura do estado do lote,
dentro da MESMA transação que já fazia a leitura/escrita:

- **`AdesaoService.aderir`** (`src/lotes/adesao.service.ts`): trava por
  `loteId` como a primeira linha do método, antes do `SELECT` de status e
  do `INSERT` de `PedidoLote` — tudo na transação por-requisição já
  existente (`app_comprador`).
- **`LotesService.fechar`** (`src/lotes/lotes.service.ts`): trava por
  `loteId` logo depois do `SET LOCAL ROLE app_service`, antes do
  `findUniqueOrThrow` que lê `pedidosLote` — dentro da transação própria
  que já existia.

Com isso, quem chega primeiro na trava (`aderir` ou `fechar`) bloqueia o
outro até o próprio commit/rollback terminar. Se `aderir` ganha, seu
`INSERT` já está commitado quando `fechar` lê `pedidosLote` — entra no
cálculo. Se `fechar` ganha, `aderir` só segue depois do commit, lê o
`status` já `FECHADO` (fresh read, pós-espera) e rejeita com
`LOTE_JA_FECHADO` — nunca mais um `201` fora do rateio.

### Resultado real: 50 execuções do mesmo cenário de corrida

Mesmo teste do caso B (8 compradores diferentes + fechamento, todos no
mesmo `Promise.all`), repetido 50 vezes seguidas na mesma execução
(`test/concorrencia-rateio.e2e-spec.ts`, reaproveitando os mesmos 8
compradores em 50 lotes diferentes):

```json
{"caso":"B (pos-fix)","execucoes":50,"N":8,"totalAdesoesAceitas":400,"totalFechamentosOk":50,"totalOrfaos":0,"diferencaMaxima":0}
```

| Métrica | Antes do fix (4 execuções manuais) | Depois do fix (50 execuções) |
|---|---|---|
| `PedidoLote` órfão (sem `costShare`/`Pagamento`) | 2 a 3 de 8, em 4/4 execuções | **0 em 50/50 execuções** (`totalOrfaos: 0`) |
| Fechamentos bem-sucedidos | 4/4 | **50/50** (`totalFechamentosOk: 50`) |
| Adesões aceitas | 32/32 (8×4) | **400/400** (8×50) |
| `|totalCost - soma(costShare)|` | 0 (só porque os órfãos ficavam de fora da soma) | **0, agora cobrindo TODO `PedidoLote` aceito** (`diferencaMaxima: 0`) |

A diferença crítica entre as duas linhas de "diferença": antes do fix, a
soma batia com `totalCost` **só porque os órfãos nunca entravam na
soma** — não era uma garantia real. Depois do fix, a soma bate **e** todo
`PedidoLote` aceito (`201`) está incluído nela, sem exceção, nas 50
execuções.

### Testes afetados

- `test/concorrencia-rateio.e2e-spec.ts`: caso B agora é `it` normal (não
  mais `it.failing`), loop de 50 execuções, critério de aceite "0 órfãos
  em todas" cumprido.
- `src/lotes/adesao.service.spec.ts` e `src/lotes/lotes.service.spec.ts`:
  novas asserções confirmando a chamada de `pg_advisory_xact_lock` nos
  dois pontos (mockada, unitário).
- `npm run test:e2e` completo, `npm test` completo e `npm run test:rls`
  re-executados depois do fix — ver `docs/estado-final.md` para os
  números consolidados da sessão.
