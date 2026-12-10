"""
Parametros do experimento OE1 (10/50/200 compradores, 3 modais).
Fonte ou premissa de cada valor documentada em PARAMETROS.md -- nao altere um
numero aqui sem atualizar a linha correspondente naquele arquivo.
"""

HUBS = ["Manaus", "Santarem", "Belem"]

HUB_DISTANCIA_KM = {
    "Manaus": 80,
    "Santarem": 850,
    "Belem": 1300,
}

HUB_CUSTO_FIXO_DESPACHO = {
    "Manaus": 1800.0,
    "Santarem": 2400.0,
    "Belem": 2000.0,
}

HUB_CAPACIDADE_M3 = {
    "Manaus": 40.0,
    "Santarem": 30.0,
    "Belem": 35.0,
}

DENSIDADE_CARGA_KG_POR_M3 = 250.0

RODOVIARIO_RS_POR_TON_KM = 0.620

FLUVIAL_RS_POR_TON_KM = 0.970
FLUVIAL_MULTIPLICADOR = {"cheia": 1.0, "seca": 1.35}

# Faixas tarifarias do aereo expresso: (limite_superior_kg, tarifa_rs_por_kg),
# em ordem crescente de limite.
AEREO_FAIXAS_RS_POR_KG = [
    (50, 70.0),
    (200, 50.0),
    (float("inf"), 30.0),
]
AEREO_CAPACIDADE_MAX_KG = 500.0

MAX_LOTES_POR_GRUPO = 6  # genes disponiveis para o AG agrupar clusters por (hub, periodo)

GA_POPULACAO = 80
GA_GERACOES = 60  # usado por v1/v2 (_rodar_ga) -- NAO mude, quebraria a reprodutibilidade das duas ja commitadas
GA_CXPB = 0.6
GA_MUTPB = 0.3
GA_TOURNSIZE = 3

# v3: 60 nao estabilizava nas seeds de ajuste para n=50,m=4 (2.47% de variacao
# nas ultimas 10 geracoes, acima do limiar de 1% fixado a priori, calculado
# ANTES de rodar o experimento v3). Com 90, o mesmo caso estabiliza (0.61%).
# Usado apenas pelo nucleo NSGA-II (_rodar_ga_nsga2) -- ver PARAMETROS.md,
# secao "v3 -- verificacao de convergencia".
GA_GERACOES_V3 = 90

LIMIAR_TEMPORAL_DIAS = 3

# --- v4: limiar adaptativo por segmento (D-A) -------------------------------
# Segmento = (hub, periodo) -- reaproveita o MESMO agrupamento que
# agrupar_por_hub_periodo() ja usa pra clusterizar; cobre as duas dimensoes de
# D-A que existem de verdade no modelo (regiao = hub, janela sazonal =
# periodo). "Categoria de produto" (a terceira dimensao citada na D-A) NAO
# existe no modelo de pedidos -- nao foi inventada sem fonte, fica registrada
# como lacuna em PARAMETROS.md.
PERIODOS = ["cheia", "seca"]
SEGMENTOS = [(hub, periodo) for hub in HUBS for periodo in PERIODOS]

# Faixa do gene de limiar adaptativo (fracao da capacidade do hub) -- MESMA
# faixa de LIMIAR_VOLUME_FRACOES_CANDIDATAS (0.5 a 1.0) usada no ajuste do
# greedy_volume, de proposito: o AG adaptativo nao pode ter um espaco de
# busca maior que a baseline fixa so por causa da faixa do gene, senao a
# comparacao fica enviesada antes mesmo de rodar.
LIMIAR_ADAPTATIVO_FRACAO_MIN = 0.5
LIMIAR_ADAPTATIVO_FRACAO_MAX = 1.0

# Penalidade de subutilizacao (v4): quando um lote fica abaixo do limiar
# adaptativo do seu segmento, soma-se custo_fixo_despacho_do_hub * fracao
# vazia -- reaproveita HUB_CUSTO_FIXO_DESPACHO (ja tem fonte, ver
# PARAMETROS.md), sem introduzir uma constante de peso nova sem justificativa.

# --- v4.1: limiar como REGRA DE NEGOCIO fixa por periodo (nao mais gene do
# AG) -- ver PARAMETROS.md, secao v4.1, para o desenho completo e a
# justificativa de cada valor. Premissa fornecida pelo autor (28/11-01/12/2026).
LIMIAR_SEGMENTO_POR_PERIODO = {
    "cheia": 0.6,
    "seca": 0.4,
}

TAMANHOS_INSTANCIA = [10, 50, 200]
N_RUNS = 30

# --- v2: protocolo de ajuste (ver PARAMETROS.md) ---------------------------

M_CANDIDATOS = [2, 3, 4, 6, 8]
LIMIAR_VOLUME_FRACOES_CANDIDATAS = [0.5, 0.6, 0.75, 0.9, 1.0]
N_TUNING_RUNS = 10

# Offsets de seed: ajuste e avaliacao usam faixas disjuntas de seed, para que
# nenhuma seed usada para ESCOLHER m/limiar seja reusada para MEDIR o
# resultado final.
OFFSET_SEED_AVALIACAO = 0       # seeds n*1000 + 0..N_RUNS-1
OFFSET_SEED_AJUSTE = 500        # seeds n*1000 + 500..500+N_TUNING_RUNS-1
