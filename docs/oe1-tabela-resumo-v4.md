# OE1 -- tabela resumo v4 (30 instancias pareadas por tamanho, limiar adaptativo por segmento)

m e limiar_fracao (greedy_volume) REUSADOS da v3 (nao re-ajustados
nesta versao -- decisao aprovada: a v4 mede o efeito do limiar
adaptativo, nao re-tuna o que a v3 ja fixou):

- n=10: m=2, limiar_fracao (greedy_volume)=0.5
- n=50: m=2, limiar_fracao (greedy_volume)=1.0
- n=200: m=2, limiar_fracao (greedy_volume)=1.0

Para kmeans_ga_adaptativo, kmeans_ga e ag_direto, cada execucao e o
PONTO DE MENOR CUSTO da fronteira de Pareto NSGA-II daquela execucao
(mesma regra da v3) -- o tempo de espera reportado e o DESSE MESMO
ponto. Fronteiras completas em docs/oe1-pareto-v4.png. Limiares
adaptativos medios escolhidos por segmento em
resultados/oe1_v4_limiares_adaptativos.json.

## Custo medio por comprador (R$) -- 6 estrategias

| n | kmeans_ga_adaptativo | kmeans_ga (v3) | ag_direto | greedy_volume | greedy_temporal | sem_consolidacao |
|---|---|---|---|---|---|---|
| 10 | 2018.19 (dp 303.04) | 1386.77 (dp 190.40) | 1418.77 (dp 184.94) | 1433.44 (dp 222.97) | 2064.10 (dp 260.67) | 2429.44 (dp 160.51) |
| 50 | 687.12 (dp 78.19) | 676.67 (dp 73.24) | 1039.79 (dp 53.98) | 693.24 (dp 68.00) | 1745.38 (dp 105.88) | 2440.58 (dp 70.31) |
| 200 | 631.85 (dp 39.64) | 628.27 (dp 36.42) | 710.11 (dp 28.11) | 609.73 (dp 32.55) | 1688.90 (dp 54.86) | 2440.80 (dp 34.30) |

## Tempo de espera medio por pedido (dias) -- 6 estrategias

| n | kmeans_ga_adaptativo | kmeans_ga (v3) | ag_direto | greedy_volume | greedy_temporal | sem_consolidacao |
|---|---|---|---|---|---|---|
| 10 | 2.02 (dp 0.66) | 2.02 (dp 0.66) | 1.89 (dp 0.73) | 1.91 (dp 0.65) | 0.13 (dp 0.11) | 0.00 (dp 0.00) |
| 50 | 9.76 (dp 0.90) | 9.55 (dp 0.92) | 3.98 (dp 0.72) | 8.96 (dp 0.95) | 0.31 (dp 0.09) | 0.00 (dp 0.00) |
| 200 | 37.78 (dp 1.68) | 38.03 (dp 1.51) | 30.53 (dp 2.64) | 12.66 (dp 0.80) | 0.35 (dp 0.04) | 0.00 (dp 0.00) |

## Reducao de custo de kmeans_ga_adaptativo vs cada estrategia -- diferenca PAREADA (mesma instancia)

| n | vs greedy_volume | vs greedy_temporal | vs sem_consolidacao | vs kmeans_ga (v3, fixo) | vs ag_direto |
|---|---|---|---|---|---|
| 10 | -40.8% (delta medio -584.76, dp 198.36) | 2.2% (delta medio 45.91, dp 344.15) | 16.9% (delta medio 411.24, dp 296.69) | -45.5% (delta medio -631.42, dp 147.79) | -42.2% (delta medio -599.42, dp 180.00) |
| 50 | 0.9% (delta medio 6.12, dp 24.64) | 60.6% (delta medio 1058.25, dp 101.77) | 71.8% (delta medio 1753.45, dp 28.56) | -1.5% (delta medio -10.45, dp 13.67) | 33.9% (delta medio 352.67, dp 48.11) |
| 200 | -3.6% (delta medio -22.12, dp 14.78) | 62.6% (delta medio 1057.05, dp 51.91) | 74.1% (delta medio 1808.95, dp 25.07) | -0.6% (delta medio -3.58, dp 10.47) | 11.0% (delta medio 78.26, dp 20.22) |
