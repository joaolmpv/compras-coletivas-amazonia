# OE1 -- tabela resumo v4.1 (limiar como regra de negocio fixa por periodo, pre-filtro)

limiar_segmento por periodo: {'cheia': 0.6, 'seca': 0.4} (premissa fornecida pelo
autor -- ver PARAMETROS.md, secao v4.1). m e limiar_fracao (greedy_volume)
reusados da v3, igual na v4.

## Custo medio por comprador (R$) -- 7 estrategias

| n | kmeans_ga_v4_1 | kmeans_ga_adaptativo (v4) | kmeans_ga (v3) | ag_direto | greedy_volume | greedy_temporal | sem_consolidacao |
|---|---|---|---|---|---|---|---|
| 10 | 1402.77 (dp 202.64) | 2018.19 (dp 303.04) | 1386.77 (dp 190.40) | 1418.77 (dp 184.94) | 1433.44 (dp 222.97) | 2064.10 (dp 260.67) | 2429.44 (dp 160.51) |
| 50 | 767.70 (dp 94.82) | 687.12 (dp 78.19) | 676.67 (dp 73.24) | 1039.79 (dp 53.98) | 693.24 (dp 68.00) | 1745.38 (dp 105.88) | 2440.58 (dp 70.31) |
| 200 | 783.71 (dp 92.95) | 631.85 (dp 39.64) | 628.27 (dp 36.42) | 710.11 (dp 28.11) | 609.73 (dp 32.55) | 1688.90 (dp 54.86) | 2440.80 (dp 34.30) |

## Tempo de espera medio por pedido (dias) -- 7 estrategias

| n | kmeans_ga_v4_1 | kmeans_ga_adaptativo (v4) | kmeans_ga (v3) | ag_direto | greedy_volume | greedy_temporal | sem_consolidacao |
|---|---|---|---|---|---|---|---|
| 10 | 1.97 (dp 0.66) | 2.02 (dp 0.66) | 2.02 (dp 0.66) | 1.89 (dp 0.73) | 1.91 (dp 0.65) | 0.13 (dp 0.11) | 0.00 (dp 0.00) |
| 50 | 9.18 (dp 0.95) | 9.76 (dp 0.90) | 9.55 (dp 0.92) | 3.98 (dp 0.72) | 8.96 (dp 0.95) | 0.31 (dp 0.09) | 0.00 (dp 0.00) |
| 200 | 41.46 (dp 2.18) | 37.78 (dp 1.68) | 38.03 (dp 1.51) | 30.53 (dp 2.64) | 12.66 (dp 0.80) | 0.35 (dp 0.04) | 0.00 (dp 0.00) |

## Reducao de custo de kmeans_ga_v4_1 vs cada estrategia -- diferenca PAREADA (mesma instancia)

| n | vs greedy_volume | vs greedy_temporal | vs sem_consolidacao | vs kmeans_ga (v3) | vs kmeans_ga_adaptativo (v4) | vs ag_direto |
|---|---|---|---|---|---|---|
| 10 | 2.1% (delta medio 30.67, dp 78.44) | 32.0% (delta medio 661.33, dp 252.24) | 42.3% (delta medio 1026.67, dp 161.27) | -1.2% (delta medio -16.00, dp 59.87) | 30.5% (delta medio 615.42, dp 165.60) | 1.1% (delta medio 16.00, dp 99.12) |
| 50 | -10.7% (delta medio -74.46, dp 62.41) | 56.0% (delta medio 977.68, dp 105.41) | 68.5% (delta medio 1672.88, dp 62.61) | -13.5% (delta medio -91.03, dp 57.83) | -11.7% (delta medio -80.58, dp 58.35) | 26.2% (delta medio 272.09, dp 69.65) |
| 200 | -28.5% (delta medio -173.98, dp 83.18) | 53.6% (delta medio 905.18, dp 86.03) | 67.9% (delta medio 1657.08, dp 78.00) | -24.7% (delta medio -155.44, dp 82.27) | -24.0% (delta medio -151.86, dp 83.14) | -10.4% (delta medio -73.61, dp 83.43) |
