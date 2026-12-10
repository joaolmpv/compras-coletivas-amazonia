# E4 — Concorrência e integridade transacional do rateio: teste real e achado (10/12/2026)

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

### Escopo desta fase

Esta é a **fase de consolidação pré-defesa** ("não implemente features
novas") — o achado é **documentado e reportado**, não corrigido aqui. Fica
registrado como item prioritário em `docs/estado-final.md`. Uma correção
futura precisaria fechar essa janela no nível de banco (ex.: o próprio
`UPDATE` de `fechar` bloquear/serializar contra `INSERT`s concorrentes em
`PedidoLote` do mesmo lote — `SELECT ... FOR UPDATE` na linha do `Lote`
antes do snapshot, ou um `pg_advisory_xact_lock` por `loteId` análogo ao
já usado em `fn_registrar_auditoria`/E6), não só na camada da aplicação.

## 3. Como reproduzir

```bash
cd apps/backend
DATABASE_URL="<local>" DIRECT_URL="<local>" \
  node --experimental-vm-modules ./node_modules/jest/bin/jest.js \
  --config ./test/jest-e2e.json concorrencia-rateio --verbose
```

Teste em `test/concorrencia-rateio.e2e-spec.ts` — fica no suite padrão de
e2e (`npm run test:e2e` já executa os dois casos); o caso B falha
(`expect(pedidosSemCostShare).toBe(0)`) de propósito, documentando o
achado em vez de escondê-lo atrás de um teste "verde" ajustado para
passar.
