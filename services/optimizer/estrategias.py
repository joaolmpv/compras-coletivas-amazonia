"""
Quatro estrategias de consolidacao de lotes, comparadas no experimento OE1:

  (a) kmeans_ga       -- K-Means (agrupamento, k derivado de m) + AG (alocacao)
  (b) ag_direto       -- AG direto sobre os pedidos, sem K-Means (1 pedido = 1 "cluster")
                          -- controle/ablacao: mede o que o K-Means realmente contribui
  (c) greedy_volume   -- fecha um lote quando atinge um limiar de volume (fracao da capacidade)
  (d) greedy_temporal -- fecha um lote a cada LIMIAR_TEMPORAL_DIAS, independente do volume

Todas avaliam o custo final com a MESMA funcao `custo_total_particao` (escolhe
o modal de menor custo por lote) e o mesmo `tempo_espera_particao` -- a unica
diferenca entre estrategias e como os pedidos sao agrupados em lotes.
"""

import math
import random
from collections import defaultdict

import numpy as np
from deap import algorithms, base, creator, tools
from sklearn.cluster import KMeans

from custo import menor_custo_modal
from parametros import (
    DENSIDADE_CARGA_KG_POR_M3,
    GA_CXPB,
    GA_GERACOES,
    GA_GERACOES_V3,
    GA_MUTPB,
    GA_POPULACAO,
    GA_TOURNSIZE,
    HUB_CAPACIDADE_M3,
    HUB_CUSTO_FIXO_DESPACHO,
    HUB_DISTANCIA_KM,
    LIMIAR_ADAPTATIVO_FRACAO_MAX,
    LIMIAR_ADAPTATIVO_FRACAO_MIN,
    LIMIAR_SEGMENTO_POR_PERIODO,
    LIMIAR_TEMPORAL_DIAS,
    MAX_LOTES_POR_GRUPO,
    RODOVIARIO_RS_POR_TON_KM,
    SEGMENTOS,
)


def agrupar_por_hub_periodo(pedidos):
    grupos = defaultdict(list)
    for p in pedidos:
        grupos[(p["hub"], p["periodo"])].append(p)
    return grupos


def custo_total_particao(lotes):
    """lotes: lista de lotes, cada lote uma lista de pedidos do MESMO (hub, periodo)."""
    total = 0.0
    for lote in lotes:
        if not lote:
            continue
        hub = lote[0]["hub"]
        periodo = lote[0]["periodo"]
        peso_kg = sum(p["peso_kg"] for p in lote)
        volume_m3 = sum(p["volume_m3"] for p in lote)

        _modal, custo = menor_custo_modal(peso_kg, hub, periodo)
        total += custo

        capacidade = HUB_CAPACIDADE_M3[hub]
        if volume_m3 > capacidade:
            excedente_kg = (volume_m3 - capacidade) * DENSIDADE_CARGA_KG_POR_M3
            total += (
                (excedente_kg / 1000.0)
                * HUB_DISTANCIA_KM[hub]
                * RODOVIARIO_RS_POR_TON_KM
                * 5  # penalidade por estourar capacidade, mesmo fator do prototipo original
            )
    return total


def tempo_espera_particao(lotes):
    """Espera (dias) de cada pedido = dia de despacho do seu lote - dia de chegada.

    Dia de despacho = max(dia_chegada) dos pedidos do lote -- o lote so pode
    sair depois que o ultimo pedido que o compoe chegou. Definicao aplicada
    igualmente as quatro estrategias, para a comparacao ser justa.
    """
    esperas = []
    for lote in lotes:
        if not lote:
            continue
        dia_despacho = max(p["dia_chegada"] for p in lote)
        for p in lote:
            esperas.append(dia_despacho - p["dia_chegada"])
    return esperas


# ---------------------------------------------------------------------------
# Nucleo comum do AG (compartilhado por kmeans_ga e ag_direto)
# ---------------------------------------------------------------------------

def _montar_lotes_de_assignment(assignment, clusters):
    lotes = defaultdict(list)
    for gene, cluster in zip(assignment, clusters):
        chave = (cluster["hub"], cluster["periodo"], gene)
        lotes[chave].extend(cluster["pedidos"])
    return list(lotes.values())


def _rodar_ga(clusters, seed):
    n = len(clusters)

    if not hasattr(creator, "FitnessMin"):
        creator.create("FitnessMin", base.Fitness, weights=(-1.0,))
        creator.create("Individual", list, fitness=creator.FitnessMin)

    # Semeia o modulo `random` GLOBAL: os operadores do DEAP (cxTwoPoint,
    # mutUniformInt, selTournament) chamam `random.*` diretamente, nao aceitam
    # uma instancia de RNG separada -- uma instancia local (random.Random(seed))
    # so controlaria a inicializacao da populacao, nao o crossover/mutacao/
    # selecao, que ficariam dependentes do estado global do processo (ordem de
    # chamadas anteriores), e portanto NAO reproduziveis pela seed.
    random.seed(seed)
    np.random.seed(seed)

    toolbox = base.Toolbox()
    toolbox.register("gene", random.randint, 0, MAX_LOTES_POR_GRUPO - 1)
    toolbox.register("individual", tools.initRepeat, creator.Individual, toolbox.gene, n)
    toolbox.register("population", tools.initRepeat, list, toolbox.individual)

    def avaliar(individuo):
        lotes = _montar_lotes_de_assignment(individuo, clusters)
        return (custo_total_particao(lotes),)

    toolbox.register("evaluate", avaliar)
    toolbox.register("mate", tools.cxTwoPoint)
    toolbox.register(
        "mutate", tools.mutUniformInt, low=0, up=MAX_LOTES_POR_GRUPO - 1, indpb=0.2
    )
    toolbox.register("select", tools.selTournament, tournsize=GA_TOURNSIZE)

    populacao = toolbox.population(n=GA_POPULACAO)

    stats = tools.Statistics(lambda ind: ind.fitness.values[0])
    stats.register("min", np.min)

    populacao, logbook = algorithms.eaSimple(
        populacao,
        toolbox,
        cxpb=GA_CXPB,
        mutpb=GA_MUTPB,
        ngen=GA_GERACOES,
        stats=stats,
        verbose=False,
    )

    melhor = tools.selBest(populacao, k=1)[0]
    custo_final = melhor.fitness.values[0]
    melhores_lotes = _montar_lotes_de_assignment(melhor, clusters)

    minimos_por_geracao = logbook.select("min")
    geracao_convergencia = next(
        g for g, valor in enumerate(minimos_por_geracao) if np.isclose(valor, custo_final)
    )

    return melhores_lotes, custo_final, minimos_por_geracao, geracao_convergencia


# ---------------------------------------------------------------------------
# (a) K-Means + Algoritmo Genetico
#
# k_grupo = min(len(grupo), ceil(m * volume_total_do_grupo / capacidade_do_hub))
#
# "volume_total/capacidade" e o numero minimo de lotes para escoar o grupo;
# multiplicar por m da ao AG, em media, m clusters por lote para recombinar --
# m=1 equivaleria a zero liberdade (cada cluster vira um lote, sem o AG poder
# fazer nada). m e escolhido por ajuste (ver tuning.py), nao fixado aqui.
# ---------------------------------------------------------------------------

def _k_grupo(volume_total_m3, capacidade_hub_m3, tamanho_grupo, m):
    k = math.ceil(m * volume_total_m3 / capacidade_hub_m3)
    return max(1, min(tamanho_grupo, k))


def _clusterizar(pedidos, m):
    clusters = []
    for (hub, periodo), lista in agrupar_por_hub_periodo(pedidos).items():
        volume_total = sum(p["volume_m3"] for p in lista)
        k = _k_grupo(volume_total, HUB_CAPACIDADE_M3[hub], len(lista), m)

        features = np.array([[p["volume_m3"], p["janela_dias"]] for p in lista])
        # random_state fixo: a decomposicao em clusters fica estavel entre as
        # execucoes de uma mesma instancia -- a variabilidade que o experimento
        # mede e a do AG (populacao/crossover/mutacao), nao a do K-Means.
        labels = KMeans(n_clusters=k, n_init=10, random_state=0).fit_predict(features)

        grupos_label = defaultdict(list)
        for pedido, label in zip(lista, labels):
            grupos_label[label].append(pedido)

        for grupo in grupos_label.values():
            clusters.append({"hub": hub, "periodo": periodo, "pedidos": grupo})
    return clusters


def estrategia_kmeans_ga(pedidos, seed, m):
    clusters = _clusterizar(pedidos, m)
    return _rodar_ga(clusters, seed)


# ---------------------------------------------------------------------------
# (b) AG direto -- sem K-Means, cada pedido e seu proprio "cluster" de tamanho 1.
# Controle/ablacao: isola o que o K-Means contribui (ou tira) do resultado do AG.
# ---------------------------------------------------------------------------

def _clusters_identidade(pedidos):
    return [
        {"hub": p["hub"], "periodo": p["periodo"], "pedidos": [p]} for p in pedidos
    ]


def estrategia_ag_direto(pedidos, seed):
    clusters = _clusters_identidade(pedidos)
    return _rodar_ga(clusters, seed)


# ---------------------------------------------------------------------------
# (c) Greedy por volume -- fecha o lote ao atingir limiar_fracao * capacidade do hub.
# limiar_fracao e escolhido por ajuste (ver tuning.py), mesmo orcamento do m do AG.
# ---------------------------------------------------------------------------

def estrategia_greedy_volume(pedidos, limiar_fracao):
    lotes = []
    for (hub, _periodo), lista in agrupar_por_hub_periodo(pedidos).items():
        lista_ordenada = sorted(lista, key=lambda p: p["dia_chegada"])
        limiar = HUB_CAPACIDADE_M3[hub] * limiar_fracao

        lote_atual = []
        volume_atual = 0.0
        for pedido in lista_ordenada:
            if volume_atual + pedido["volume_m3"] > limiar and lote_atual:
                lotes.append(lote_atual)
                lote_atual = []
                volume_atual = 0.0
            lote_atual.append(pedido)
            volume_atual += pedido["volume_m3"]
        if lote_atual:
            lotes.append(lote_atual)

    return lotes


# ---------------------------------------------------------------------------
# (d) Fechamento por limiar temporal fixo -- nao faz parte do protocolo de
# ajuste (so kmeans_ga e greedy_volume recebem orcamento de ajuste).
# ---------------------------------------------------------------------------

def estrategia_greedy_temporal(pedidos):
    buckets = defaultdict(list)
    for p in pedidos:
        bucket = p["dia_chegada"] // LIMIAR_TEMPORAL_DIAS
        buckets[(p["hub"], p["periodo"], bucket)].append(p)

    return list(buckets.values())


# ---------------------------------------------------------------------------
# (e) Sem consolidacao -- cada pedido despachado sozinho (v3, baseline original
# do prototipo, reintroduzida a pedido do protocolo v3).
# ---------------------------------------------------------------------------

def estrategia_sem_consolidacao(pedidos):
    return [[p] for p in pedidos]


# ---------------------------------------------------------------------------
# v3: nucleo NSGA-II (aptidao multiobjetivo: custo + tempo de espera medio).
#
# Mantido SEPARADO de `_rodar_ga` (nucleo mono-objetivo usado pela v1/v2) para
# nao quebrar a reprodutibilidade de `experimento.py`/`experimento_v2.py` --
# aqueles scripts continuam chamando `estrategia_kmeans_ga`/`estrategia_ag_direto`
# exatamente como rodaram originalmente.
# ---------------------------------------------------------------------------

def _rodar_ga_nsga2(clusters, seed):
    n = len(clusters)

    if not hasattr(creator, "FitnessMulti"):
        creator.create("FitnessMulti", base.Fitness, weights=(-1.0, -1.0))
        creator.create("IndividualMulti", list, fitness=creator.FitnessMulti)

    # Ver comentario equivalente em _rodar_ga: os operadores do DEAP usam
    # `random.*` global, nao uma instancia local -- precisa semear o modulo
    # inteiro, nao só os sorteios de cxpb/mutpb escritos explicitamente abaixo.
    random.seed(seed)
    np.random.seed(seed)

    def avaliar(individuo):
        lotes = _montar_lotes_de_assignment(individuo, clusters)
        custo = custo_total_particao(lotes)
        esperas = tempo_espera_particao(lotes)
        espera_media = sum(esperas) / len(esperas) if esperas else 0.0
        return custo, espera_media

    toolbox = base.Toolbox()
    toolbox.register("gene", random.randint, 0, MAX_LOTES_POR_GRUPO - 1)
    toolbox.register(
        "individual", tools.initRepeat, creator.IndividualMulti, toolbox.gene, n
    )
    toolbox.register("population", tools.initRepeat, list, toolbox.individual)
    toolbox.register("evaluate", avaliar)
    toolbox.register("mate", tools.cxTwoPoint)
    toolbox.register(
        "mutate", tools.mutUniformInt, low=0, up=MAX_LOTES_POR_GRUPO - 1, indpb=0.2
    )
    toolbox.register("select", tools.selNSGA2)

    populacao = toolbox.population(n=GA_POPULACAO)
    for ind, fit in zip(populacao, map(toolbox.evaluate, populacao)):
        ind.fitness.values = fit
    populacao = toolbox.select(populacao, len(populacao))

    minimos_custo_por_geracao = [min(ind.fitness.values[0] for ind in populacao)]

    for _gen in range(1, GA_GERACOES_V3):
        descendentes = tools.selTournamentDCD(populacao, len(populacao))
        descendentes = [toolbox.clone(ind) for ind in descendentes]

        for ind1, ind2 in zip(descendentes[::2], descendentes[1::2]):
            if random.random() <= GA_CXPB:
                toolbox.mate(ind1, ind2)
            if random.random() <= GA_MUTPB:
                toolbox.mutate(ind1)
            if random.random() <= GA_MUTPB:
                toolbox.mutate(ind2)
            del ind1.fitness.values
            del ind2.fitness.values

        invalidos = [ind for ind in descendentes if not ind.fitness.valid]
        for ind, fit in zip(invalidos, map(toolbox.evaluate, invalidos)):
            ind.fitness.values = fit

        populacao = toolbox.select(populacao + descendentes, GA_POPULACAO)
        minimos_custo_por_geracao.append(min(ind.fitness.values[0] for ind in populacao))

    custo_final_min = minimos_custo_por_geracao[-1]
    geracao_convergencia = next(
        g for g, valor in enumerate(minimos_custo_por_geracao) if np.isclose(valor, custo_final_min)
    )

    frente = tools.sortNondominated(populacao, len(populacao), first_front_only=True)[0]
    frente_pareto = []
    vistos = set()
    for ind in frente:
        chave = ind.fitness.values
        if chave in vistos:
            continue
        vistos.add(chave)
        custo, espera = ind.fitness.values
        lotes = _montar_lotes_de_assignment(ind, clusters)
        frente_pareto.append({"custo": custo, "espera_media": espera, "lotes": lotes})
    frente_pareto.sort(key=lambda p: p["custo"])

    return frente_pareto, minimos_custo_por_geracao, geracao_convergencia


def estrategia_kmeans_ga_nsga2(pedidos, seed, m):
    clusters = _clusterizar(pedidos, m)
    return _rodar_ga_nsga2(clusters, seed)


def estrategia_ag_direto_nsga2(pedidos, seed):
    clusters = _clusters_identidade(pedidos)
    return _rodar_ga_nsga2(clusters, seed)


# ---------------------------------------------------------------------------
# v4 (D-A): limiar de fechamento adaptativo por segmento (hub, periodo),
# virando gene real do AG -- nao mais fixo como em greedy_volume/kmeans_ga
# (v3). Mantido SEPARADO de _rodar_ga_nsga2 (mesmo motivo de sempre: nao
# alterar o que v3 ja rodou e reportou). "Categoria de produto" (terceira
# dimensao da D-A) nao existe no modelo de pedidos -- nao foi inventada sem
# fonte; ver PARAMETROS.md.
#
# Cromossomo: [genes_de_atribuicao (um por cluster, inteiros, como sempre) |
# genes_de_limiar (um por segmento, reais, em [LIMIAR_ADAPTATIVO_FRACAO_MIN,
# LIMIAR_ADAPTATIVO_FRACAO_MAX])]. Crossover/mutacao aplicados SEPARADAMENTE
# por tipo de gene (recorte padrao do DEAP pra cromossomo misto) -- nunca um
# cxTwoPoint/mutUniformInt flat, que poderia trocar um inteiro de atribuicao
# por um real de limiar (ou vice-versa) e quebrar a semantica.
# ---------------------------------------------------------------------------

def custo_total_particao_v4(lotes, limiares_por_segmento):
    """Como custo_total_particao, mas com penalidade de subutilizacao: lote
    abaixo do limiar adaptativo do seu segmento soma
    HUB_CUSTO_FIXO_DESPACHO[hub] * fracao_vazia -- reaproveita um parametro
    que ja tem fonte, sem introduzir peso novo sem justificativa (ver
    PARAMETROS.md, secao v4)."""
    total = 0.0
    for lote in lotes:
        if not lote:
            continue
        hub = lote[0]["hub"]
        periodo = lote[0]["periodo"]
        peso_kg = sum(p["peso_kg"] for p in lote)
        volume_m3 = sum(p["volume_m3"] for p in lote)

        _modal, custo = menor_custo_modal(peso_kg, hub, periodo)
        total += custo

        capacidade = HUB_CAPACIDADE_M3[hub]
        if volume_m3 > capacidade:
            excedente_kg = (volume_m3 - capacidade) * DENSIDADE_CARGA_KG_POR_M3
            total += (
                (excedente_kg / 1000.0)
                * HUB_DISTANCIA_KM[hub]
                * RODOVIARIO_RS_POR_TON_KM
                * 5
            )

        limiar_fracao = limiares_por_segmento[(hub, periodo)]
        limiar_volume = capacidade * limiar_fracao
        if volume_m3 < limiar_volume:
            fracao_vazia = (limiar_volume - volume_m3) / limiar_volume
            total += HUB_CUSTO_FIXO_DESPACHO[hub] * fracao_vazia
    return total


def _montar_lotes_e_limiares(individuo, clusters, n_assignment):
    assignment = individuo[:n_assignment]
    limiares_lista = individuo[n_assignment:]
    limiares_por_segmento = dict(zip(SEGMENTOS, limiares_lista))
    lotes = _montar_lotes_de_assignment(assignment, clusters)
    return lotes, limiares_por_segmento


def _clip_limiares(limiares):
    return [
        min(LIMIAR_ADAPTATIVO_FRACAO_MAX, max(LIMIAR_ADAPTATIVO_FRACAO_MIN, v))
        for v in limiares
    ]


def _mate_adaptativo(ind1, ind2, n_assignment):
    a1, l1 = list(ind1[:n_assignment]), list(ind1[n_assignment:])
    a2, l2 = list(ind2[:n_assignment]), list(ind2[n_assignment:])
    tools.cxTwoPoint(a1, a2)
    tools.cxBlend(l1, l2, alpha=0.5)
    l1, l2 = _clip_limiares(l1), _clip_limiares(l2)
    ind1[:] = a1 + l1
    ind2[:] = a2 + l2
    return ind1, ind2


def _mutate_adaptativo(individuo, n_assignment):
    assignment = list(individuo[:n_assignment])
    limiares = list(individuo[n_assignment:])
    (assignment,) = tools.mutUniformInt(
        assignment, low=0, up=MAX_LOTES_POR_GRUPO - 1, indpb=0.2
    )
    (limiares,) = tools.mutGaussian(limiares, mu=0.0, sigma=0.1, indpb=0.2)
    limiares = _clip_limiares(limiares)
    individuo[:] = assignment + limiares
    return (individuo,)


def _rodar_ga_nsga2_adaptativo(clusters, seed):
    n_assignment = len(clusters)

    if not hasattr(creator, "FitnessMulti"):
        creator.create("FitnessMulti", base.Fitness, weights=(-1.0, -1.0))
        creator.create("IndividualMulti", list, fitness=creator.FitnessMulti)

    random.seed(seed)
    np.random.seed(seed)

    def criar_individuo():
        assignment = [random.randint(0, MAX_LOTES_POR_GRUPO - 1) for _ in range(n_assignment)]
        limiares = [
            random.uniform(LIMIAR_ADAPTATIVO_FRACAO_MIN, LIMIAR_ADAPTATIVO_FRACAO_MAX)
            for _ in SEGMENTOS
        ]
        return creator.IndividualMulti(assignment + limiares)

    def avaliar(individuo):
        lotes, limiares_por_segmento = _montar_lotes_e_limiares(individuo, clusters, n_assignment)
        custo = custo_total_particao_v4(lotes, limiares_por_segmento)
        esperas = tempo_espera_particao(lotes)
        espera_media = sum(esperas) / len(esperas) if esperas else 0.0
        return custo, espera_media

    toolbox = base.Toolbox()
    toolbox.register("individual", criar_individuo)
    toolbox.register("population", tools.initRepeat, list, toolbox.individual)
    toolbox.register("evaluate", avaliar)
    toolbox.register("mate", _mate_adaptativo, n_assignment=n_assignment)
    toolbox.register("mutate", _mutate_adaptativo, n_assignment=n_assignment)
    toolbox.register("select", tools.selNSGA2)

    populacao = toolbox.population(n=GA_POPULACAO)
    for ind, fit in zip(populacao, map(toolbox.evaluate, populacao)):
        ind.fitness.values = fit
    populacao = toolbox.select(populacao, len(populacao))

    minimos_custo_por_geracao = [min(ind.fitness.values[0] for ind in populacao)]

    for _gen in range(1, GA_GERACOES_V3):
        descendentes = tools.selTournamentDCD(populacao, len(populacao))
        descendentes = [toolbox.clone(ind) for ind in descendentes]

        for ind1, ind2 in zip(descendentes[::2], descendentes[1::2]):
            if random.random() <= GA_CXPB:
                toolbox.mate(ind1, ind2)
            if random.random() <= GA_MUTPB:
                toolbox.mutate(ind1)
            if random.random() <= GA_MUTPB:
                toolbox.mutate(ind2)
            del ind1.fitness.values
            del ind2.fitness.values

        invalidos = [ind for ind in descendentes if not ind.fitness.valid]
        for ind, fit in zip(invalidos, map(toolbox.evaluate, invalidos)):
            ind.fitness.values = fit

        populacao = toolbox.select(populacao + descendentes, GA_POPULACAO)
        minimos_custo_por_geracao.append(min(ind.fitness.values[0] for ind in populacao))

    custo_final_min = minimos_custo_por_geracao[-1]
    geracao_convergencia = next(
        g for g, valor in enumerate(minimos_custo_por_geracao) if np.isclose(valor, custo_final_min)
    )

    frente = tools.sortNondominated(populacao, len(populacao), first_front_only=True)[0]
    frente_pareto = []
    vistos = set()
    for ind in frente:
        chave = ind.fitness.values
        if chave in vistos:
            continue
        vistos.add(chave)
        custo, espera = ind.fitness.values
        lotes, limiares_por_segmento = _montar_lotes_e_limiares(ind, clusters, n_assignment)
        frente_pareto.append(
            {
                "custo": custo,
                "espera_media": espera,
                "lotes": lotes,
                "limiares_por_segmento": limiares_por_segmento,
            }
        )
    frente_pareto.sort(key=lambda p: p["custo"])

    return frente_pareto, minimos_custo_por_geracao, geracao_convergencia


def estrategia_kmeans_ga_adaptativo(pedidos, seed, m):
    clusters = _clusterizar(pedidos, m)
    return _rodar_ga_nsga2_adaptativo(clusters, seed)


# ---------------------------------------------------------------------------
# v4.1 (D-A, redesenho): limiar deixa de ser gene do AG (v4 deu resultado
# pior -- o AG explorava o limite inferior do gene em vez de formar lotes
# melhores, ver PARAMETROS.md secao v4) e passa a ser REGRA DE NEGOCIO fixa
# por periodo (LIMIAR_SEGMENTO_POR_PERIODO) -- pre-filtro ANTES do AG, nao
# mais parte da fitness. O AG volta a ter exatamente o cromossomo da v3 (so
# genes de atribuicao, nenhum gene de limiar) -- so que agora rodando
# SOMENTE sobre os clusters elegiveis (volume >= limiar_segmento x
# capacidade_hub). Clusters abaixo do limiar nao entram no problema de
# otimizacao do AG -- seus pedidos vao, agrupados por segmento, num unico
# "lote nao otimizado" que ainda e custeado normalmente (nenhuma demanda e
# descartada da comparacao).
# ---------------------------------------------------------------------------

def _filtrar_clusters_por_limiar_segmento(clusters):
    """Retorna (clusters_elegiveis, excluidos_por_segmento) -- excluidos e um
    dict {(hub, periodo): [pedidos]} com os pedidos de TODOS os clusters
    daquele segmento que nao atingiram o limiar, juntados num unico lote."""
    elegiveis = []
    excluidos_por_segmento = defaultdict(list)
    for cluster in clusters:
        hub, periodo = cluster["hub"], cluster["periodo"]
        volume_total = sum(p["volume_m3"] for p in cluster["pedidos"])
        limiar_volume = LIMIAR_SEGMENTO_POR_PERIODO[periodo] * HUB_CAPACIDADE_M3[hub]
        if volume_total >= limiar_volume:
            elegiveis.append(cluster)
        else:
            excluidos_por_segmento[(hub, periodo)].extend(cluster["pedidos"])
    return elegiveis, excluidos_por_segmento


def estrategia_kmeans_ga_v4_1(pedidos, seed, m):
    clusters = _clusterizar(pedidos, m)
    elegiveis, excluidos_por_segmento = _filtrar_clusters_por_limiar_segmento(clusters)
    lotes_excluidos = [lista for lista in excluidos_por_segmento.values() if lista]

    if len(elegiveis) < 2:
        # Caso extremo -- achado real rodando o experimento (nao so
        # teorico): com 0 ou 1 cluster elegivel nao ha NENHUMA decisao de
        # verdade pro AG tomar (0 = nada a otimizar; 1 = um unico cluster
        # sempre forma um unico lote, seja qual for o gene -- custo
        # identico). Alem de nao ter sentido rodar um AG sem escolha real,
        # tools.cxTwoPoint (reusado sem alteracao de _rodar_ga_nsga2) exige
        # cromossomo de tamanho >= 2 -- com 1 cluster ele quebra
        # (ValueError: empty range in randint(1, 0)).
        lotes_elegiveis = [c["pedidos"] for c in elegiveis]
        lotes = lotes_elegiveis + lotes_excluidos
        custo = custo_total_particao(lotes)
        esperas = tempo_espera_particao(lotes)
        espera_media = sum(esperas) / len(esperas) if esperas else 0.0
        ponto_unico = {"custo": custo, "espera_media": espera_media, "lotes": lotes}
        return [ponto_unico], [custo], 0

    # Nucleo do AG reusado SEM NENHUMA alteracao (mesma funcao da v3) --
    # roda so sobre os clusters elegiveis.
    frente_pareto, minimos_custo_por_geracao, geracao_convergencia = _rodar_ga_nsga2(elegiveis, seed)

    custo_fixo_excluidos = custo_total_particao(lotes_excluidos) if lotes_excluidos else 0.0
    esperas_excluidos = tempo_espera_particao(lotes_excluidos) if lotes_excluidos else []

    frente_ajustada = []
    for ponto in frente_pareto:
        esperas_elegiveis = tempo_espera_particao(ponto["lotes"])
        todas_esperas = esperas_elegiveis + esperas_excluidos
        espera_media_total = sum(todas_esperas) / len(todas_esperas) if todas_esperas else 0.0
        frente_ajustada.append(
            {
                "custo": ponto["custo"] + custo_fixo_excluidos,
                "espera_media": espera_media_total,
                "lotes": ponto["lotes"] + lotes_excluidos,
            }
        )

    # custo_fixo_excluidos e CONSTANTE (nao depende da decisao do AG) -- soma
    # uniforme desloca a curva de convergencia sem mudar seu formato, mantem
    # o relatorio consistente com o custo final (que tambem inclui os
    # excluidos).
    minimos_ajustados = [v + custo_fixo_excluidos for v in minimos_custo_por_geracao]

    return frente_ajustada, minimos_ajustados, geracao_convergencia
