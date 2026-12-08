# OE4 — Reputação de fornecedores: parâmetros e decisões

> Histórico completo das decisões tomadas durante a implementação do OE4,
> mesmo espírito de `services/optimizer/PARAMETROS.md` (OE1): toda fonte/
> premissa de cada parâmetro, registrada antes de rodar o experimento, e
> nenhum parâmetro reajustado depois de ver o resultado (regra #9 do
> CLAUDE.md).

## 1. Mudança de API de sentimento (08/12/2026)

**Enunciado original**: Google Cloud Natural Language API.
**Decisão 1 (usuário, 08/12/2026)**: trocar para HuggingFace Inference API
— GCP exige billing pré-pago (~R$200) pra ativar, inviável pro TCC.

**Bloqueio real encontrado ao testar** (não hipotético — testado contra a
conta real do usuário com o token fornecido): a rota atual da HuggingFace
("Inference Providers", que substituiu a antiga
`api-inference.huggingface.co`, DNS não resolve mais) devolveu
`402 Purchase pre-paid credits` para os 3 modelos testados, incluindo o
`cardiffnlp/twitter-xlm-roberta-base-sentiment` pedido — bloqueio de
produto/conta, não de configuração (`canPay: false`, `billingMode:
"prepaid"` confirmado via `/api/whoami-v2`).

**Decisão 2 (usuário, mesma conversa)**: rodar o MESMO modelo localmente
via `@huggingface/transformers` (ONNX, roda no próprio processo Node) —
sem custo, sem chamada de rede em runtime (só no primeiro download do
modelo), sem risco de a demo da defesa depender de uma API externa estar
no ar.

**Modelo usado**: `onnx-community/twitter-xlm-roberta-base-sentiment-ONNX`
— conversão ONNX oficial do mesmo `cardiffnlp/twitter-xlm-roberta-base-
sentiment` pedido no enunciado original, 3 classes (`negative`/`neutral`/
`positive`), multilíngue (cobre pt-BR). `dtype: 'q8'` (quantizado) pra
reduzir o tamanho do download.

Ver `src/reputacao/sentimento.service.ts`.

## 2. As 4 métricas operacionais — fórmula exata e 2 ajustes necessários

O enunciado (CLAUDE.md seção 7) lista "taxa de entrega no prazo, índice
de cancelamento, pontualidade de despacho, fidelidade de quantidade". O
usuário redefiniu a 4ª métrica em 08/12/2026 para "taxa de resposta a
intenções" (`IntencaoCompra` `ACEITA`/`RECUSADA`). Dois ajustes foram
necessários contra o schema real (verificado antes de implementar, não
depois):

1. **`StatusIntencaoCompra` não tem `ACEITA`/`RECUSADA`** — só
   `ATIVA`/`EXPIRADA`/`CASADA` (E4 passo 4.3). Não existe nenhuma ação do
   fornecedor sobre uma `IntencaoCompra` individual — quem o fornecedor de
   fato aceita/recusa é o `Lote` `CANDIDATO` (confirmar/recusar, E4 passo
   4.4). Substituído por **taxa de resposta a lotes candidatos**:
   `lotes com status != CANDIDATO / total de lotes recebidos`.
2. **`Lote` não tem coluna `updatedAt`** — não há como medir "respondeu em
   até 48h" (não existe timestamp de quando a transição de status
   aconteceu). O corte de 48h foi removido; a métrica é uma taxa de
   resposta pura (respondeu ou ainda não).

Fórmulas finais (todas em `src/reputacao/metricas.service.ts`):

| Métrica | Fórmula | Direção |
|---|---|---|
| Taxa de entrega | `lotes ENTREGUE / total de lotes` | maior = melhor |
| Índice de não-cancelamento | `1 − (lotes CANCELADO por FORNECEDOR_RECUSOU ou FORNECEDOR_NAO_DESPACHOU) / total` | maior = melhor |
| Pontualidade de despacho | dentre lotes com `dispatchDate`, fração cujo `dispatchDate − createdAt` ≤ `prazoMaximoEsperaDias` da `DisponibilidadeFornecedor` vigente no momento da criação do lote | maior = melhor |
| Taxa de resposta | `lotes com status != CANDIDATO / total de lotes` | maior = melhor |

Fornecedor sem nenhum lote: todas as métricas = `0.5` (neutro, nem
penaliza nem favorece — mesma convenção do sentimento neutro).
`DEMANDA_INSUFICIENTE`/`EXPIRACAO_SEM_CONFIRMACAO` não contam contra o
índice de cancelamento — não são culpa do fornecedor.

## 3. Índice composto — pesos

Enunciado original: `score = 0,4×sentimento + 0,6×média_métricas`.
**Decisão do usuário (08/12/2026)**, pesos explícitos por métrica,
substituindo a fórmula original:

```
score = 0,30×taxaEntrega + 0,20×indiceNaoCancelamento
       + 0,20×pontualidadeDespacho + 0,15×taxaResposta
       + 0,15×médiaSentimento
```

Ver `src/reputacao/reputacao.service.ts`.

## 4. Dados simulados — metodologia da verdade oculta

"Dados simulados de fornecedores (mínimo 20 avaliações por fornecedor)"
exigia uma forma honesta de validar o índice composto sem circularidade.
Abordagem: cada um dos 50 fornecedores simulados recebe um parâmetro
**oculto** de qualidade real `thetaF` (uniforme entre 0 e 1) — nunca
usado em nenhuma fórmula de score (`metricas.service.ts`/
`reputacao.service.ts` nunca o enxergam). A partir de `thetaF`, com
ruído, são gerados os dados **observáveis**: taxa de entrega, atraso de
despacho, cancelamentos, notas e comentários das avaliações
(`src/reputacao/seed-reputacao.ts`). O índice composto é calculado só a
partir do observável. A correlação de Pearson testa se ele recupera o
sinal oculto — mesmo tipo de validação que o OE1 fez com instâncias
sintéticas.

RNG seedado (`mulberry32`, seed fixo `20261208`) — reprodutível, nenhum
parâmetro de geração foi reajustado depois de ver o resultado da
correlação (regra #9).

**Garantia estrutural, não "ajuste de critério"**: a geração é
probabilística (40 lotes por fornecedor, limiar de entrega entre 30% e
95% conforme `thetaF`), e um top-up determinístico garante o mínimo de
20 avaliações exigido pelo enunciado quando a amostra aleatória de um
fornecedor específico fica abaixo disso — isso é um requisito de **dados**
explícito do enunciado, não uma manipulação do **resultado** da
correlação.

## 5. Resultado honesto (08/12/2026, primeira e única execução)

```
Correlação de Pearson (reputationScore × thetaF oculto): r = 0,9428
n = 50 fornecedores
Interpretação: correlação forte
Critério do OE4 (|r| ≥ 0,6): ATINGIDO
```

Ver `services/reputacao/resultado-correlacao.json` (apps/backend/src/reputacao/).
Nenhum peso, fórmula de métrica ou parâmetro de geração foi alterado
depois de rodar isto.

## 6. Achados reais de RLS corrigidos durante a implementação

- `Fornecedor.reputationScore`/`Avaliacao.sentimentScore`: GRANT/política
  nunca existiam pra `app_service` (lacuna documentada desde a E1/E4) —
  corrigido na migration `20261208100000`.
- **Achado novo**: `GRANT UPDATE ON "Fornecedor" TO app_fornecedor` (desde
  a E3) nunca tinha lista de colunas — ou seja, cobria `reputationScore`
  também, com a única defesa sendo a DTO da aplicação
  (`AtualizarFornecedorSchema` só aceita `name`). Inconsistente com o
  padrão estrutural que `PedidoLote.costShare`/`Avaliacao.sentimentScore`
  já tinham. Corrigido na migration `20261208110000` (GRANT restrito a
  `"name"`).

## 7. Testes

`test:rls`: 88 → 94 casos (23a–23f). Unit: `metricas.service.ts` (100%),
`sentimento.service.ts` (100%), `reputacao.service.ts` (86%),
`reputacao.module.ts` (100%) — todos ≥70%. `seed-reputacao.ts` e
`analisar-correlacao.ts` são scripts standalone de experimento (mesma
categoria dos scripts Python do OE1): a lógica pura (`gerarLote`,
`gerarComentarioERating`, `mulberry32`, `pearson`, `interpretar`) é
testada via Jest; a orquestração (`main()`, leitura/escrita no banco) foi
validada por execução real completa (não por teste mockado) — rodou,
gerou os 50 fornecedores com ≥20 avaliações cada, e produziu o resultado
da seção 5. Cobertura agregada da pasta `src/reputacao/`: 63% (abaixo do
mínimo de 70% só por causa dos dois scripts standalone — risco sinalizado
explicitamente, não escondido).
