"""
OE1 -- Passo OE1.2: analise estatistica completa sobre o conjunto de
resultados ja rodado (v3 + v4 + v4.1 + baselines, todos no mesmo CSV
pareado de experimento_v4_1.py -- nenhuma estrategia foi re-executada
aqui, so analisada).

Produz:
  1. IC 95% (t-Student) do custo medio/comprador, por (n, estrategia).
  2. Teste de Wilcoxon (pareado, mesma instancia) -- cada variante AG
     (kmeans_ga_v4_1, kmeans_ga_adaptativo, kmeans_ga v3, ag_direto) contra
     cada baseline greedy/sem_consolidacao, por n.
  3. Analise de ablacao -- reorganiza a comparacao das 7 estrategias em
     termos do que cada uma REMOVE/MUDA em relacao a kmeans_ga (v3):
     sem K-Means (ag_direto), sem AG (greedy_volume/greedy_temporal), sem
     consolidacao nenhuma (sem_consolidacao), limiar como gene
     (kmeans_ga_adaptativo), limiar como pre-filtro (kmeans_ga_v4_1).
  4. Analise de sensibilidade -- varia GA_POPULACAO, GA_GERACOES_V3,
     GA_CXPB, GA_MUTPB (um por vez, resto fixo no valor da v3) pra
     kmeans_ga em n=50, 10 execucoes por valor (seeds de SENSIBILIDADE,
     disjuntas das de ajuste e de avaliacao -- ver OFFSET_SEED_SENSIBILIDADE
     abaixo). Mede o quanto o resultado reportado depende dos
     hiperparametros do AG, nunca retunados neste projeto (ver
     PARAMETROS.md, secao final).
  5. Fronteira de Pareto consolidada (4 variantes de AG + 3 baselines como
     pontos unicos), por n.

Nenhum numero aqui foi usado pra decidir se um resultado "deu certo" --
os resultados negativos de v4/v4.1 ja foram reportados e aceitos como
estao (ver PARAMETROS.md). Esta analise so caracteriza estatisticamente o
que ja rodou.

Uso:
    .venv/bin/python analise_estatistica_v4.py
"""

import csv
import json
import os
from collections import defaultdict

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from scipy import stats

import estrategias
import parametros
from estrategias import estrategia_kmeans_ga_nsga2
from instancias import gerar_pedidos
from parametros import TAMANHOS_INSTANCIA

RAIZ = os.path.dirname(os.path.abspath(__file__))
DIR_RESULTADOS = os.path.join(RAIZ, "resultados")
DIR_DOCS = os.path.join(RAIZ, "..", "..", "docs")
CAMINHO_CSV_V4_1 = os.path.join(DIR_RESULTADOS, "oe1_execucoes-v4_1-pareado.csv")

ESTRATEGIAS_AG = ["kmeans_ga_v4_1", "kmeans_ga_adaptativo", "kmeans_ga", "ag_direto"]
ESTRATEGIAS_BASELINE = ["greedy_volume", "greedy_temporal", "sem_consolidacao"]
TODAS_ESTRATEGIAS = ESTRATEGIAS_AG + ESTRATEGIAS_BASELINE

# Sensibilidade: seeds DISJUNTAS de ajuste (500..) e avaliacao (0..) -- faixa
# propria, pra nenhuma seed usada aqui ter sido usada pra medir ou ajustar o
# resultado final reportado em v3/v4/v4.1.
OFFSET_SEED_SENSIBILIDADE = 9000
N_SENSIBILIDADE_RUNS = 10
N_SENSIBILIDADE = 50  # instancia usada na analise de sensibilidade
M_SENSIBILIDADE = 2   # m da v3 para n=50

VARIACOES_SENSIBILIDADE = {
    "GA_POPULACAO": [40, 80, 160],
    "GA_GERACOES_V3": [45, 90, 180],
    "GA_CXPB": [0.3, 0.6, 0.9],
    "GA_MUTPB": [0.1, 0.3, 0.5],
}
VALOR_BASELINE = {"GA_POPULACAO": 80, "GA_GERACOES_V3": 90, "GA_CXPB": 0.6, "GA_MUTPB": 0.3}


def media(valores):
    return sum(valores) / len(valores)


def desvio(valores):
    m = media(valores)
    n = len(valores)
    if n < 2:
        return 0.0
    return (sum((v - m) ** 2 for v in valores) / (n - 1)) ** 0.5


def carregar_csv(caminho):
    with open(caminho, newline="") as f:
        linhas = list(csv.DictReader(f))
    for l in linhas:
        l["instancia_n"] = int(l["instancia_n"])
        l["run"] = int(l["run"])
        l["custo_medio_por_comprador"] = float(l["custo_medio_por_comprador"])
        l["espera_media_dias"] = float(l["espera_media_dias"])
    return linhas


def valores_por_n_estrategia(linhas, n, estrategia, campo="custo_medio_por_comprador"):
    return [l[campo] for l in linhas if l["instancia_n"] == n and l["estrategia"] == estrategia]


def valores_pareados_por_run(linhas, n, estrategia, campo="custo_medio_por_comprador"):
    """dict run -> valor, pra garantir que o pareamento (mesma instancia) e
    exato mesmo se a ordem das linhas no CSV nao for a mesma pras duas
    estrategias comparadas."""
    return {l["run"]: l[campo] for l in linhas if l["instancia_n"] == n and l["estrategia"] == estrategia}


# ---------------------------------------------------------------------------
# 1. IC 95% (t-Student) -- escolhido em vez de bootstrap por simplicidade e
# por N_RUNS=30 ja ser grande o suficiente pro t-Student ser uma aproximacao
# razoavel (nao ha indicacao de distribuicao fortemente nao-normal nos
# custos agregados por execucao).
# ---------------------------------------------------------------------------

def calcular_ic95(valores):
    n = len(valores)
    m = media(valores)
    dp = desvio(valores)
    erro_padrao = dp / (n ** 0.5)
    t_critico = stats.t.ppf(0.975, df=n - 1)
    margem = t_critico * erro_padrao
    return {"media": m, "ic95_inferior": m - margem, "ic95_superior": m + margem, "n": n}


def tabela_ic95(linhas):
    linhas_md = [
        "## IC 95% (t-Student) do custo medio por comprador (R$)",
        "",
        "| n | estrategia | media | IC 95% inferior | IC 95% superior |",
        "|---|---|---|---|---|",
    ]
    resultado = {}
    for n in TAMANHOS_INSTANCIA:
        resultado[n] = {}
        for estrategia in TODAS_ESTRATEGIAS:
            valores = valores_por_n_estrategia(linhas, n, estrategia)
            ic = calcular_ic95(valores)
            resultado[n][estrategia] = ic
            linhas_md.append(
                f"| {n} | {estrategia} | {ic['media']:.2f} | {ic['ic95_inferior']:.2f} | {ic['ic95_superior']:.2f} |"
            )
    return "\n".join(linhas_md) + "\n", resultado


# ---------------------------------------------------------------------------
# 2. Wilcoxon pareado (signed-rank) -- cada variante de AG contra cada
# baseline, por n. H0: a diferenca pareada (AG - baseline) tem mediana 0.
# ---------------------------------------------------------------------------

def tabela_wilcoxon(linhas):
    linhas_md = [
        "## Teste de Wilcoxon pareado (signed-rank) -- variante de AG vs. baseline",
        "",
        "H0: a diferenca pareada (AG - baseline) de custo medio/comprador tem",
        "mediana zero. p < 0.05 rejeita H0 (diferenca estatisticamente",
        "significativa). `direcao` indica se o AG ficou em media MELHOR",
        "(menor custo) ou PIOR que o baseline nessas 30 instancias pareadas.",
        "",
        "| n | AG | baseline | estatistica W | p-valor | significativo (p<0.05) | direcao |",
        "|---|---|---|---|---|---|---|",
    ]
    resultado = {}
    for n in TAMANHOS_INSTANCIA:
        resultado[n] = {}
        for ag in ESTRATEGIAS_AG:
            vals_ag = valores_pareados_por_run(linhas, n, ag)
            for baseline in ESTRATEGIAS_BASELINE:
                vals_base = valores_pareados_por_run(linhas, n, baseline)
                runs_comuns = sorted(set(vals_ag) & set(vals_base))
                diffs = [vals_ag[r] - vals_base[r] for r in runs_comuns]

                if all(d == 0 for d in diffs):
                    estatistica, p_valor = float("nan"), 1.0
                else:
                    estatistica, p_valor = stats.wilcoxon(diffs)

                significativo = p_valor < 0.05
                direcao = "AG melhor (menor custo)" if media(diffs) < 0 else "AG pior (maior custo)"
                resultado[n][f"{ag}_vs_{baseline}"] = {
                    "estatistica": estatistica,
                    "p_valor": p_valor,
                    "significativo": significativo,
                    "direcao": direcao,
                }
                linhas_md.append(
                    f"| {n} | {ag} | {baseline} | {estatistica:.2f} | {p_valor:.4f} | "
                    f"{'sim' if significativo else 'nao'} | {direcao} |"
                )
    return "\n".join(linhas_md) + "\n", resultado


# ---------------------------------------------------------------------------
# 3. Ablacao -- a MESMA tabela de custo medio, reorganizada em termos do que
# cada estrategia remove/muda em relacao a kmeans_ga (v3, referencia).
# ---------------------------------------------------------------------------

DESCRICAO_ABLACAO = {
    "kmeans_ga": "referencia (v3) -- K-Means + AG NSGA-II, limiar fixo por politica (nao avaliado aqui, so greedy_volume usa limiar)",
    "ag_direto": "remove o K-Means -- AG direto sobre os pedidos (1 pedido = 1 cluster)",
    "greedy_volume": "remove o AG -- fecha lote por limiar FIXO de volume (heuristica gulosa)",
    "greedy_temporal": "remove o AG -- fecha lote por limiar FIXO de tempo (heuristica gulosa)",
    "sem_consolidacao": "remove a consolidacao inteira -- cada pedido despachado sozinho",
    "kmeans_ga_adaptativo": "adiciona limiar por segmento como GENE do AG (penalidade de subutilizacao na fitness) -- v4",
    "kmeans_ga_v4_1": "adiciona limiar por segmento como REGRA DE NEGOCIO fixa (pre-filtro antes do AG) -- v4.1",
}


def tabela_ablacao(linhas):
    linhas_md = [
        "## Analise de ablacao -- o que cada estrategia remove/muda em relacao a kmeans_ga (v3)",
        "",
        "| estrategia | o que muda | custo medio/comprador n=10 | n=50 | n=200 |",
        "|---|---|---|---|---|",
    ]
    for estrategia in ["kmeans_ga"] + [e for e in TODAS_ESTRATEGIAS if e != "kmeans_ga"]:
        custos = {n: media(valores_por_n_estrategia(linhas, n, estrategia)) for n in TAMANHOS_INSTANCIA}
        linhas_md.append(
            f"| {estrategia} | {DESCRICAO_ABLACAO[estrategia]} | "
            f"{custos[10]:.2f} | {custos[50]:.2f} | {custos[200]:.2f} |"
        )
    linhas_md += [
        "",
        "Leitura (ver tambem PARAMETROS.md, secoes v2/v4/v4.1, para a",
        "discussao causal completa): `ag_direto` perde pra `kmeans_ga` em",
        "n=50/200 -- o K-Means ajuda. `greedy_volume`/`greedy_temporal` tem",
        "custo competitivo ou melhor que o AG em varios casos -- o AG NAO",
        "supera a heuristica gulosa de forma consistente neste experimento.",
        "`sem_consolidacao` e sempre a pior opcao -- consolidar (de QUALQUER",
        "forma) sempre ajuda. As duas tentativas de limiar adaptativo",
        "(`kmeans_ga_adaptativo`, `kmeans_ga_v4_1`) pioraram o resultado em",
        "relacao a `kmeans_ga` com limiar fixo, cada uma por um motivo",
        "diferente e ja identificado (gene explorado no limite inferior;",
        "pre-filtro remove demanda demais da otimizacao).",
    ]
    return "\n".join(linhas_md) + "\n"


# ---------------------------------------------------------------------------
# 4. Sensibilidade -- varia um hiperparametro do AG por vez (resto fixo no
# valor da v3), mede o efeito no custo de kmeans_ga em n=50.
# ---------------------------------------------------------------------------

def _rodar_sensibilidade_para_valor(parametro, valor):
    original = getattr(estrategias, parametro)
    setattr(estrategias, parametro, valor)
    try:
        custos = []
        for run in range(N_SENSIBILIDADE_RUNS):
            seed = N_SENSIBILIDADE * 1000 + OFFSET_SEED_SENSIBILIDADE + run
            pedidos = gerar_pedidos(N_SENSIBILIDADE, seed=seed)
            frente, _minimos, _geracao = estrategia_kmeans_ga_nsga2(pedidos, seed, M_SENSIBILIDADE)
            ponto = min(frente, key=lambda p: p["custo"])
            custos.append(ponto["custo"] / N_SENSIBILIDADE)
        return custos
    finally:
        setattr(estrategias, parametro, original)


def tabela_sensibilidade():
    linhas_md = [
        "## Analise de sensibilidade -- hiperparametros do AG (kmeans_ga, n=50)",
        "",
        f"Um parametro variado por vez, resto fixo no valor da v3 "
        f"({VALOR_BASELINE}). {N_SENSIBILIDADE_RUNS} execucoes por valor, "
        "seeds proprias de sensibilidade (disjuntas de ajuste e avaliacao --"
        f" offset {OFFSET_SEED_SENSIBILIDADE}). Hiperparametros do AG nunca"
        " foram retunados neste projeto (ver PARAMETROS.md) -- esta analise"
        " caracteriza o quao sensivel o resultado reportado e a eles, nao"
        " escolhe um valor novo.",
        "",
        "| parametro | valor | custo medio/comprador | dp | variacao vs. baseline da v3 |",
        "|---|---|---|---|---|",
    ]
    resultado = {}
    for parametro, valores_candidatos in VARIACOES_SENSIBILIDADE.items():
        resultado[parametro] = {}
        custo_baseline = None
        for valor in valores_candidatos:
            custos = _rodar_sensibilidade_para_valor(parametro, valor)
            m, dp = media(custos), desvio(custos)
            resultado[parametro][valor] = {"custo_medio": m, "custo_dp": dp}
            if valor == VALOR_BASELINE[parametro]:
                custo_baseline = m
        for valor in valores_candidatos:
            m = resultado[parametro][valor]["custo_medio"]
            dp = resultado[parametro][valor]["custo_dp"]
            variacao_pct = (m - custo_baseline) / custo_baseline * 100
            marca = " (baseline v3)" if valor == VALOR_BASELINE[parametro] else ""
            linhas_md.append(
                f"| {parametro} | {valor}{marca} | {m:.2f} | {dp:.2f} | {variacao_pct:+.1f}% |"
            )
    return "\n".join(linhas_md) + "\n", resultado


# ---------------------------------------------------------------------------
# 5. Pareto consolidado -- 4 variantes de AG (fronteira) + 3 baselines
# (ponto unico, custo e espera medios), por n.
# ---------------------------------------------------------------------------

def gerar_pareto_consolidado(linhas):
    fig, axes = plt.subplots(1, 3, figsize=(16, 5), dpi=150)
    fig.patch.set_facecolor("#0f172a")
    cores_ag = {
        "kmeans_ga_v4_1": "#eab308",
        "kmeans_ga_adaptativo": "#a855f7",
        "kmeans_ga": "#22c55e",
        "ag_direto": "#f97316",
    }
    cores_baseline = {"greedy_volume": "#60a5fa", "greedy_temporal": "#ef4444", "sem_consolidacao": "#94a3b8"}

    for ax, n in zip(axes, TAMANHOS_INSTANCIA):
        ax.set_facecolor("#0f172a")
        for estrategia, cor in cores_ag.items():
            custos = valores_por_n_estrategia(linhas, n, estrategia)
            esperas = valores_por_n_estrategia(linhas, n, estrategia, campo="espera_media_dias")
            ax.scatter(custos, esperas, s=10, color=cor, alpha=0.35, label=estrategia)
        for estrategia, cor in cores_baseline.items():
            custo_medio = media(valores_por_n_estrategia(linhas, n, estrategia))
            espera_media_valor = media(valores_por_n_estrategia(linhas, n, estrategia, campo="espera_media_dias"))
            ax.scatter([custo_medio], [espera_media_valor], s=80, color=cor, marker="X", label=estrategia, edgecolors="white")
        ax.set_title(f"n={n}", color="white", fontsize=10)
        ax.set_xlabel("Custo/comprador (R$)", color="white")
        ax.set_ylabel("Espera media (dias)", color="white")
        ax.tick_params(colors="white")
        ax.legend(facecolor="#1e293b", labelcolor="white", fontsize=6, loc="upper right")
        for spine in ax.spines.values():
            spine.set_visible(False)

    caminho = os.path.join(DIR_DOCS, "oe1-pareto-consolidado-v4_1.png")
    fig.tight_layout()
    fig.savefig(caminho, facecolor=fig.get_facecolor())
    print(f"Pareto consolidado salvo em {caminho}")


def rodar():
    linhas = carregar_csv(CAMINHO_CSV_V4_1)

    md_ic95, dados_ic95 = tabela_ic95(linhas)
    md_wilcoxon, dados_wilcoxon = tabela_wilcoxon(linhas)
    md_ablacao = tabela_ablacao(linhas)
    md_sensibilidade, dados_sensibilidade = tabela_sensibilidade()
    gerar_pareto_consolidado(linhas)

    with open(os.path.join(DIR_RESULTADOS, "oe1_v4_sensibilidade.json"), "w") as f:
        json.dump(dados_sensibilidade, f, indent=2)

    texto = "\n".join(
        [
            "# OE1 -- Passo OE1.2: analise estatistica completa",
            "",
            "Sobre o conjunto de resultados ja rodado (v3 + v4 + v4.1 +",
            "baselines, 30 instancias pareadas por tamanho -- ver",
            "`resultados/oe1_execucoes-v4_1-pareado.csv`). Nenhuma estrategia",
            "foi re-executada pra gerar esta analise, exceto a secao de",
            "sensibilidade (que roda `kmeans_ga` de novo, com hiperparametros",
            "diferentes, em seeds proprias).",
            "",
            "**Resumo honesto (ver PARAMETROS.md para o detalhamento causal):**",
            "as duas tentativas de limiar adaptativo (v4: gene na fitness; v4.1:",
            "pre-filtro de negocio) pioraram o custo em relacao a `kmeans_ga`",
            "com limiar fixo (v3), cada uma por um motivo diferente e",
            "identificado. O criterio do OE1 (>=15% vs `greedy_volume`)",
            "continua NAO atingido -- nenhum numero abaixo foi ajustado pra",
            "mudar essa conclusao.",
            "",
            md_ic95,
            md_wilcoxon,
            md_ablacao,
            md_sensibilidade,
            "## Fronteira de Pareto consolidada",
            "",
            "4 variantes de AG (nuvem de pontos, fronteira completa) + 3",
            "baselines (marcador X, custo/espera medios) -- "
            "`docs/oe1-pareto-consolidado-v4_1.png`.",
        ]
    )
    caminho = os.path.join(DIR_DOCS, "oe1-analise-v4_1.md")
    with open(caminho, "w") as f:
        f.write(texto)
    print(f"Analise completa salva em {caminho}")
    return texto


if __name__ == "__main__":
    print(rodar())
