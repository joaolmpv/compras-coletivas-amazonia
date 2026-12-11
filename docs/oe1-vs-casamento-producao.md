# OE1 (algoritmo genético) vs. `CasamentoService` (produção) — não são o mesmo algoritmo

> Pedido explícito de verificação (consolidação pré-defesa, 11/12/2026):
> confirmar se a heurística real de formação de lote (`CasamentoService`,
> E5) é equivalente à política `greedy_volume` calibrada do OE1, ou em
> que difere — para a monografia não afirmar que "o sistema usa o
> algoritmo genético" quando o que roda de verdade é outra coisa.

## Resposta direta

**Não são equivalentes, e `CasamentoService` não compartilha código,
parâmetro nem dado de entrada com nenhuma estratégia do OE1** (nem o GA,
nem `greedy_volume`, nem `greedy_temporal`). O backend NestJS **nunca
chama** o otimizador Python em runtime — confirmado por busca no código
(`child_process`/`spawn`/`python`/chamada HTTP: zero ocorrências em
`apps/backend/src`). O plano original (`design-backend.md` seção 7/13.1:
"`POST /optimize` → decisão de fechar ou não um lote") **nunca foi
implementado** — o `E5` real (`CasamentoService`) foi construído de forma
independente, sem esse contrato.

## Por que não são comparáveis — problemas diferentes

| | OE1 (`greedy_volume`, baseline calibrado) | `CasamentoService` (produção) |
|---|---|---|
| **O que decide** | Quando um lote de pedidos (volume conhecido) está "cheio o suficiente" pra fechar | Se existe correspondência viável entre o que compradores querem e o que um fornecedor específico declarou que oferece |
| **Entrada** | Lista de pedidos simulados com `volume_m3` e `dia_chegada`, agrupados por `(hub, período)` | `IntencaoCompra` (ATIVA) × `DisponibilidadeFornecedor` (vigente), cruzados por `(produtoId, hubId)` — dados reais, não simulados |
| **Limiar de "fechar"** | Fração fixa e **calibrada por ajuste** (`tuning.py`) da capacidade do hub (`limiar_fracao * HUB_CAPACIDADE_M3[hub]`) — o MESMO limiar pra qualquer fornecedor | `quantidadeMinima` **declarada pelo próprio fornecedor** em `DisponibilidadeFornecedor` (dado de negócio, não parâmetro calibrado) — dobrada só para `categoria = ALTO_VALOR` (`ALTO_VALOR_FATOR_QUANTIDADE_MINIMA = 2`) |
| **Critério de ordem** | Ordem de chegada (`dia_chegada`) dentro do período — primeiro a chegar, primeiro a entrar no lote em formação | Ordem de prioridade por reputação (`reputationScore >= REPUTACAO_PREFERENCIAL_MINIMA`, depois reputação mais alta, depois menor desperdício) — só entra em jogo quando há disputa pela capacidade do hub |
| **Conceito de fornecedor** | Não existe — o OE1 nunca modela "quem oferece o produto", só agrega demanda | Central — todo lote pertence a UM fornecedor específico, cuja disponibilidade declarada é que define a janela de match |
| **Categoria de produto** (`PERECIVEL`/`SENSIVEL`/`ALTO_VALOR`) | Não existe no modelo do OE1 | Condiciona a regra (janela de dias pra `PERECIVEL`, documentação simulada pra `SENSIVEL`, fator 2x pra `ALTO_VALOR`) |
| **O que está sendo otimizado** | Custo de frete (fixo + variável por m³) — o OE1 *compara* custo entre estratégias | `CasamentoService` não calcula nem compara custo nenhum para decidir match — só verifica viabilidade (soma ≥ mínimo) e capacidade; o custo (`totalCost`) só é calculado depois, no fechamento (`LotesService.fechar`), já fora do escopo do casamento |

## O que de fato veio do D-A original

A decisão D-A ("limiar adaptativo", 12/11/2026) originalmente imaginava
que o limiar de fechamento viesse do AG, por segmento `(hub, período)`, e
chegasse ao backend via um contrato `POST /optimize`. Na prática:

- O **experimento** (OE1 v4/v4.1) testou essa ideia isoladamente, com
  **resultado honesto negativo** — tanto o limiar-como-gene (v4) quanto o
  limiar-como-regra-fixa-por-período (v4.1) tiveram custo **pior** que a
  v3 (sem limiar adaptativo), documentado em
  `services/optimizer/PARAMETROS.md` e `docs/oe1-analise-v4_1.md`. Ou
  seja: mesmo se o OE1 estivesse de fato conectado à aplicação, o
  resultado do próprio experimento não recomendaria usar essa variante.
- O **produto** (`CasamentoService`, E5) foi implementado sem nunca
  consumir esse resultado — resolveu o problema de match de um jeito
  próprio, porque o problema que precisava resolver (cruzar intenção
  declarada × disponibilidade declarada de um fornecedor real) é
  estruturalmente diferente do que o OE1 simula (fila de pedidos
  chegando, sem fornecedor).

## Recomendação para a monografia

- **Correto**: "o OE1 é um experimento que testa se um algoritmo genético
  (K-Means + GA) reduz o custo de frete em relação a heurísticas greedy
  calibradas, usando instâncias simuladas — o resultado para a variante
  de limiar adaptativo foi negativo (v4/v4.1), e a plataforma em produção
  usa uma heurística de match própria (prioridade por reputação),
  independente do experimento."
- **Incorreto / vai gerar pergunta difícil na banca**: qualquer frase que
  diga que "o sistema forma os lotes com o algoritmo genético" ou que "a
  reputação/otimização calculada no OE1 está rodando na aplicação" — isso
  não corresponde ao código real (ver também `docs/estado-final.md` seção
  6, mesmo achado para a reputação do OE4).
