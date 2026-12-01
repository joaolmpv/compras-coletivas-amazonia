# OE1 -- Passo OE1.2: analise estatistica completa

Sobre o conjunto de resultados ja rodado (v3 + v4 + v4.1 +
baselines, 30 instancias pareadas por tamanho -- ver
`resultados/oe1_execucoes-v4_1-pareado.csv`). Nenhuma estrategia
foi re-executada pra gerar esta analise, exceto a secao de
sensibilidade (que roda `kmeans_ga` de novo, com hiperparametros
diferentes, em seeds proprias).

**Resumo honesto (ver PARAMETROS.md para o detalhamento causal):**
as duas tentativas de limiar adaptativo (v4: gene na fitness; v4.1:
pre-filtro de negocio) pioraram o custo em relacao a `kmeans_ga`
com limiar fixo (v3), cada uma por um motivo diferente e
identificado. O criterio do OE1 (>=15% vs `greedy_volume`)
continua NAO atingido -- nenhum numero abaixo foi ajustado pra
mudar essa conclusao.

## IC 95% (t-Student) do custo medio por comprador (R$)

| n | estrategia | media | IC 95% inferior | IC 95% superior |
|---|---|---|---|---|
| 10 | kmeans_ga_v4_1 | 1402.77 | 1325.81 | 1479.73 |
| 10 | kmeans_ga_adaptativo | 2018.19 | 1903.10 | 2133.28 |
| 10 | kmeans_ga | 1386.77 | 1314.46 | 1459.08 |
| 10 | ag_direto | 1418.77 | 1348.53 | 1489.01 |
| 10 | greedy_volume | 1433.44 | 1348.75 | 1518.12 |
| 10 | greedy_temporal | 2064.10 | 1965.10 | 2163.10 |
| 10 | sem_consolidacao | 2429.44 | 2368.48 | 2490.40 |
| 50 | kmeans_ga_v4_1 | 767.70 | 731.69 | 803.71 |
| 50 | kmeans_ga_adaptativo | 687.12 | 657.43 | 716.81 |
| 50 | kmeans_ga | 676.67 | 648.86 | 704.49 |
| 50 | ag_direto | 1039.79 | 1019.29 | 1060.29 |
| 50 | greedy_volume | 693.24 | 667.41 | 719.07 |
| 50 | greedy_temporal | 1745.38 | 1705.16 | 1785.59 |
| 50 | sem_consolidacao | 2440.58 | 2413.87 | 2467.28 |
| 200 | kmeans_ga_v4_1 | 783.71 | 748.41 | 819.02 |
| 200 | kmeans_ga_adaptativo | 631.85 | 616.80 | 646.91 |
| 200 | kmeans_ga | 628.27 | 614.44 | 642.11 |
| 200 | ag_direto | 710.11 | 699.43 | 720.78 |
| 200 | greedy_volume | 609.73 | 597.37 | 622.09 |
| 200 | greedy_temporal | 1688.90 | 1668.06 | 1709.73 |
| 200 | sem_consolidacao | 2440.80 | 2427.77 | 2453.83 |

## Teste de Wilcoxon pareado (signed-rank) -- variante de AG vs. baseline

H0: a diferenca pareada (AG - baseline) de custo medio/comprador tem
mediana zero. p < 0.05 rejeita H0 (diferenca estatisticamente
significativa). `direcao` indica se o AG ficou em media MELHOR
(menor custo) ou PIOR que o baseline nessas 30 instancias pareadas.

| n | AG | baseline | estatistica W | p-valor | significativo (p<0.05) | direcao |
|---|---|---|---|---|---|---|
| 10 | kmeans_ga_v4_1 | greedy_volume | 0.00 | 0.0679 | nao | AG melhor (menor custo) |
| 10 | kmeans_ga_v4_1 | greedy_temporal | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 10 | kmeans_ga_v4_1 | sem_consolidacao | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 10 | kmeans_ga_adaptativo | greedy_volume | 0.00 | 0.0000 | sim | AG pior (maior custo) |
| 10 | kmeans_ga_adaptativo | greedy_temporal | 190.00 | 0.3931 | nao | AG melhor (menor custo) |
| 10 | kmeans_ga_adaptativo | sem_consolidacao | 12.00 | 0.0000 | sim | AG melhor (menor custo) |
| 10 | kmeans_ga | greedy_volume | 0.00 | 0.0260 | sim | AG melhor (menor custo) |
| 10 | kmeans_ga | greedy_temporal | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 10 | kmeans_ga | sem_consolidacao | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 10 | ag_direto | greedy_volume | 9.00 | 0.2065 | nao | AG melhor (menor custo) |
| 10 | ag_direto | greedy_temporal | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 10 | ag_direto | sem_consolidacao | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 50 | kmeans_ga_v4_1 | greedy_volume | 1.00 | 0.0000 | sim | AG pior (maior custo) |
| 50 | kmeans_ga_v4_1 | greedy_temporal | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 50 | kmeans_ga_v4_1 | sem_consolidacao | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 50 | kmeans_ga_adaptativo | greedy_volume | 175.00 | 0.3581 | nao | AG melhor (menor custo) |
| 50 | kmeans_ga_adaptativo | greedy_temporal | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 50 | kmeans_ga_adaptativo | sem_consolidacao | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 50 | kmeans_ga | greedy_volume | 2.00 | 0.0006 | sim | AG melhor (menor custo) |
| 50 | kmeans_ga | greedy_temporal | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 50 | kmeans_ga | sem_consolidacao | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 50 | ag_direto | greedy_volume | 0.00 | 0.0000 | sim | AG pior (maior custo) |
| 50 | ag_direto | greedy_temporal | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 50 | ag_direto | sem_consolidacao | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 200 | kmeans_ga_v4_1 | greedy_volume | 0.00 | 0.0000 | sim | AG pior (maior custo) |
| 200 | kmeans_ga_v4_1 | greedy_temporal | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 200 | kmeans_ga_v4_1 | sem_consolidacao | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 200 | kmeans_ga_adaptativo | greedy_volume | 6.00 | 0.0000 | sim | AG pior (maior custo) |
| 200 | kmeans_ga_adaptativo | greedy_temporal | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 200 | kmeans_ga_adaptativo | sem_consolidacao | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 200 | kmeans_ga | greedy_volume | 11.00 | 0.0000 | sim | AG pior (maior custo) |
| 200 | kmeans_ga | greedy_temporal | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 200 | kmeans_ga | sem_consolidacao | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 200 | ag_direto | greedy_volume | 0.00 | 0.0000 | sim | AG pior (maior custo) |
| 200 | ag_direto | greedy_temporal | 0.00 | 0.0000 | sim | AG melhor (menor custo) |
| 200 | ag_direto | sem_consolidacao | 0.00 | 0.0000 | sim | AG melhor (menor custo) |

## Analise de ablacao -- o que cada estrategia remove/muda em relacao a kmeans_ga (v3)

| estrategia | o que muda | custo medio/comprador n=10 | n=50 | n=200 |
|---|---|---|---|---|
| kmeans_ga | referencia (v3) -- K-Means + AG NSGA-II, limiar fixo por politica (nao avaliado aqui, so greedy_volume usa limiar) | 1386.77 | 676.67 | 628.27 |
| kmeans_ga_v4_1 | adiciona limiar por segmento como REGRA DE NEGOCIO fixa (pre-filtro antes do AG) -- v4.1 | 1402.77 | 767.70 | 783.71 |
| kmeans_ga_adaptativo | adiciona limiar por segmento como GENE do AG (penalidade de subutilizacao na fitness) -- v4 | 2018.19 | 687.12 | 631.85 |
| ag_direto | remove o K-Means -- AG direto sobre os pedidos (1 pedido = 1 cluster) | 1418.77 | 1039.79 | 710.11 |
| greedy_volume | remove o AG -- fecha lote por limiar FIXO de volume (heuristica gulosa) | 1433.44 | 693.24 | 609.73 |
| greedy_temporal | remove o AG -- fecha lote por limiar FIXO de tempo (heuristica gulosa) | 2064.10 | 1745.38 | 1688.90 |
| sem_consolidacao | remove a consolidacao inteira -- cada pedido despachado sozinho | 2429.44 | 2440.58 | 2440.80 |

Leitura (ver tambem PARAMETROS.md, secoes v2/v4/v4.1, para a
discussao causal completa): `ag_direto` perde pra `kmeans_ga` em
n=50/200 -- o K-Means ajuda. `greedy_volume`/`greedy_temporal` tem
custo competitivo ou melhor que o AG em varios casos -- o AG NAO
supera a heuristica gulosa de forma consistente neste experimento.
`sem_consolidacao` e sempre a pior opcao -- consolidar (de QUALQUER
forma) sempre ajuda. As duas tentativas de limiar adaptativo
(`kmeans_ga_adaptativo`, `kmeans_ga_v4_1`) pioraram o resultado em
relacao a `kmeans_ga` com limiar fixo, cada uma por um motivo
diferente e ja identificado (gene explorado no limite inferior;
pre-filtro remove demanda demais da otimizacao).

## Analise de sensibilidade -- hiperparametros do AG (kmeans_ga, n=50)

Um parametro variado por vez, resto fixo no valor da v3 ({'GA_POPULACAO': 80, 'GA_GERACOES_V3': 90, 'GA_CXPB': 0.6, 'GA_MUTPB': 0.3}). 10 execucoes por valor, seeds proprias de sensibilidade (disjuntas de ajuste e avaliacao -- offset 9000). Hiperparametros do AG nunca foram retunados neste projeto (ver PARAMETROS.md) -- esta analise caracteriza o quao sensivel o resultado reportado e a eles, nao escolhe um valor novo.

| parametro | valor | custo medio/comprador | dp | variacao vs. baseline da v3 |
|---|---|---|---|---|
| GA_POPULACAO | 40 | 639.97 | 59.21 | +0.0% |
| GA_POPULACAO | 80 (baseline v3) | 639.97 | 58.96 | +0.0% |
| GA_POPULACAO | 160 | 636.37 | 60.26 | -0.6% |
| GA_GERACOES_V3 | 45 | 645.75 | 60.82 | +0.9% |
| GA_GERACOES_V3 | 90 (baseline v3) | 639.97 | 58.96 | +0.0% |
| GA_GERACOES_V3 | 180 | 636.37 | 60.26 | -0.6% |
| GA_CXPB | 0.3 | 639.97 | 59.21 | +0.0% |
| GA_CXPB | 0.6 (baseline v3) | 639.97 | 58.96 | +0.0% |
| GA_CXPB | 0.9 | 642.15 | 60.26 | +0.3% |
| GA_MUTPB | 0.1 | 644.48 | 63.50 | +0.7% |
| GA_MUTPB | 0.3 (baseline v3) | 639.97 | 58.96 | +0.0% |
| GA_MUTPB | 0.5 | 639.97 | 60.89 | +0.0% |

## Fronteira de Pareto consolidada

4 variantes de AG (nuvem de pontos, fronteira completa) + 3
baselines (marcador X, custo/espera medios) -- `docs/oe1-pareto-consolidado-v4_1.png`.