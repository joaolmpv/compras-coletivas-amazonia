# D-A — Limiar Adaptativo

**Data:** 12/11/2026  
**Aprovado por:** João de Lima Paiva

## Decisão

O limiar de fechamento de lote deixa de ser um valor fixo de configuração e passa a ser uma **variável de decisão do Algoritmo Genético**, definida por segmento:

- **Segmento** = combinação de (rota × região × categoria de produto)
- Cada segmento tem seu próprio limiar dentro de limites definidos pelo fornecedor e por janelas sazonais
- O AG otimiza os limiares como parte do cromossomo (ver PARAMETROS.md)

## Motivação

Limiares fixos ignoram a heterogeneidade real da demanda amazônica:
- Rotas fluviais têm janelas sazonais (cheia/seca)
- Categorias de produto têm densidades de demanda diferentes
- Regiões periféricas têm padrões distintos de agrupamento de pedidos

## Implementação

- **OE1 v4**: cromossomo expandido = [genes de rota, limiar por segmento]
- **Baseline**: políticas fixas (greedy_volume, greedy_temporal) continuam como baseline de comparação
- **Restrições**: limiar não pode violar `quantidadeMinima`/`quantidadeMaxima` do fornecedor

## Impacto no banco

Nenhum — o limiar é variável de experimento (OE1), não persistido no banco de produção.

## Referência no TCC

Seção de Metodologia — OE1, subseção de Algoritmo Genético.
