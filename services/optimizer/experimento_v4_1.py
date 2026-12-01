"""
Experimento OE1 v4.1 -- redesenho do limiar adaptativo (D-A) depois do
resultado negativo da v4 (ver PARAMETROS.md, secao v4): o limiar deixa de
ser gene do AG (penalidade na fitness) e passa a ser REGRA DE NEGOCIO fixa
por periodo -- pre-filtro ANTES do AG, nao mais parte da otimizacao.

Mudancas em relacao a v4:
  1. Nova 7a estrategia: kmeans_ga_v4_1 -- cromossomo volta a ser o da v3
     (so genes de atribuicao, sem gene de limiar); clusters cujo volume nao
     atinge LIMIAR_SEGMENTO_POR_PERIODO[periodo] * capacidade_do_hub ficam
     de fora do problema de otimizacao do AG -- seus pedidos vao, agrupados
     por segmento, num unico lote "nao otimizado", ainda custeado
     normalmente (nenhuma demanda e descartada da comparacao).
  2. TODAS as estrategias de v3 e v4 continuam EXATAMENTE como estavam --
     "kmeans_ga_v4_1 ao lado das outras, nao substitui nenhuma" (pedido
     explicito do usuario). Nenhuma funcao anterior foi alterada.
  3. Mesmas 30 instancias pareadas por tamanho, mesmo m reusado da v3
     (ver PARAMETROS_V3_POR_N em experimento_v4.py), mesmas seeds de
     avaliacao de sempre.

Achado notavel na v4.1 (ver smoke test antes de rodar o experimento
completo): pra n=10, NENHUM cluster atinge o limiar -- a instancia toda
cai no lote "nao otimizado" (o AG nao tem nada pra otimizar). Isso e
esperado (volume por pedido e pequeno, poucos pedidos por segmento em
instancias pequenas) e reportado como esta, nao escondido.

Uso:
    .venv/bin/python experimento_v4_1.py
"""

import csv
import json
import os
import subprocess
import sys
from importlib.metadata import version

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

from estrategias import (
    _clusterizar,
    _filtrar_clusters_por_limiar_segmento,
    custo_total_particao,
    estrategia_ag_direto_nsga2,
    estrategia_greedy_temporal,
    estrategia_greedy_volume,
    estrategia_kmeans_ga_adaptativo,
    estrategia_kmeans_ga_nsga2,
    estrategia_kmeans_ga_v4_1,
    estrategia_sem_consolidacao,
    tempo_espera_particao,
)
from instancias import gerar_pedidos
from parametros import LIMIAR_SEGMENTO_POR_PERIODO, N_RUNS, OFFSET_SEED_AVALIACAO, TAMANHOS_INSTANCIA

RAIZ = os.path.dirname(os.path.abspath(__file__))
DIR_RESULTADOS = os.path.join(RAIZ, "resultados")
DIR_DOCS = os.path.join(RAIZ, "..", "..", "docs")

# m e limiar_fracao (greedy_volume) REUSADOS da v3 -- ver experimento_v4.py.
PARAMETROS_V3_POR_N = {
    10: {"m": 2, "limiar_fracao": 0.5},
    50: {"m": 2, "limiar_fracao": 1.0},
    200: {"m": 2, "limiar_fracao": 1.0},
}

ESTRATEGIAS_BASELINE = ("greedy_volume", "greedy_temporal", "sem_consolidacao")
ESTRATEGIAS_GA = ("kmeans_ga_v4_1", "kmeans_ga_adaptativo", "kmeans_ga", "ag_direto")
TODAS_ESTRATEGIAS = ESTRATEGIAS_GA + ESTRATEGIAS_BASELINE


def media(valores):
    return sum(valores) / len(valores)


def desvio(valores):
    m = media(valores)
    return (sum((v - m) ** 2 for v in valores) / len(valores)) ** 0.5


def gravar_metadados():
    try:
        commit_hash = (
            subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=RAIZ).decode().strip()
        )
    except Exception:
        commit_hash = "desconhecido (git rev-parse falhou)"

    metadados = {
        "commit_hash": commit_hash,
        "commit_hash_nota": (
            "HEAD no momento da execucao -- e o commit ANTERIOR ao que "
            "adiciona estes resultados, ja que os proprios resultados ainda "
            "nao estavam commitados quando o experimento rodou."
        ),
        "python_version": sys.version,
        "bibliotecas": {
            "deap": version("deap"),
            "numpy": version("numpy"),
            "scikit-learn": version("scikit-learn"),
            "matplotlib": version("matplotlib"),
            "scipy": version("scipy"),
        },
        "parametros_reusados_da_v3": PARAMETROS_V3_POR_N,
        "limiar_segmento_por_periodo": LIMIAR_SEGMENTO_POR_PERIODO,
    }
    caminho = os.path.join(DIR_RESULTADOS, "oe1_v4_1_metadados.json")
    with open(caminho, "w") as f:
        json.dump(metadados, f, indent=2)
    print(f"Metadados salvos em {caminho}")


def rodar():
    os.makedirs(DIR_RESULTADOS, exist_ok=True)
    os.makedirs(DIR_DOCS, exist_ok=True)
    gravar_metadados()

    linhas_csv = []
    pontos_pareto = {n: {"kmeans_ga_v4_1": [], "kmeans_ga_adaptativo": [], "kmeans_ga": [], "ag_direto": []} for n in TAMANHOS_INSTANCIA}
    taxa_exclusao = {n: [] for n in TAMANHOS_INSTANCIA}

    for n in TAMANHOS_INSTANCIA:
        m = PARAMETROS_V3_POR_N[n]["m"]
        limiar_fracao = PARAMETROS_V3_POR_N[n]["limiar_fracao"]

        for run in range(N_RUNS):
            seed = n * 1000 + OFFSET_SEED_AVALIACAO + run
            pedidos = gerar_pedidos(n, seed=seed)

            resultados_run = {}

            clusters = _clusterizar(pedidos, m)
            elegiveis, excluidos = _filtrar_clusters_por_limiar_segmento(clusters)
            n_pedidos_excluidos = sum(len(v) for v in excluidos.values())
            taxa_exclusao[n].append(n_pedidos_excluidos / n)

            frente_v41, _minimos_v41, geracao_v41 = estrategia_kmeans_ga_v4_1(pedidos, seed, m)
            pontos_pareto[n]["kmeans_ga_v4_1"].extend((p["custo"] / n, p["espera_media"]) for p in frente_v41)
            ponto_v41 = min(frente_v41, key=lambda p: p["custo"])
            resultados_run["kmeans_ga_v4_1"] = {
                "custo": ponto_v41["custo"],
                "espera": ponto_v41["espera_media"],
                "geracoes_convergencia": geracao_v41,
            }

            frente_adapt, _minimos_adapt, geracao_adapt = estrategia_kmeans_ga_adaptativo(pedidos, seed, m)
            pontos_pareto[n]["kmeans_ga_adaptativo"].extend(
                (p["custo"] / n, p["espera_media"]) for p in frente_adapt
            )
            ponto_adapt = min(frente_adapt, key=lambda p: p["custo"])
            resultados_run["kmeans_ga_adaptativo"] = {
                "custo": ponto_adapt["custo"],
                "espera": ponto_adapt["espera_media"],
                "geracoes_convergencia": geracao_adapt,
            }

            frente_ga, _minimos_ga, geracao_ga = estrategia_kmeans_ga_nsga2(pedidos, seed, m)
            pontos_pareto[n]["kmeans_ga"].extend((p["custo"] / n, p["espera_media"]) for p in frente_ga)
            ponto_ga = min(frente_ga, key=lambda p: p["custo"])
            resultados_run["kmeans_ga"] = {
                "custo": ponto_ga["custo"],
                "espera": ponto_ga["espera_media"],
                "geracoes_convergencia": geracao_ga,
            }

            frente_direto, _minimos_direto, geracao_direto = estrategia_ag_direto_nsga2(pedidos, seed)
            pontos_pareto[n]["ag_direto"].extend(
                (p["custo"] / n, p["espera_media"]) for p in frente_direto
            )
            ponto_direto = min(frente_direto, key=lambda p: p["custo"])
            resultados_run["ag_direto"] = {
                "custo": ponto_direto["custo"],
                "espera": ponto_direto["espera_media"],
                "geracoes_convergencia": geracao_direto,
            }

            lotes_volume = estrategia_greedy_volume(pedidos, limiar_fracao)
            resultados_run["greedy_volume"] = {
                "custo": custo_total_particao(lotes_volume),
                "espera": media(tempo_espera_particao(lotes_volume)),
                "geracoes_convergencia": "",
            }

            lotes_temporal = estrategia_greedy_temporal(pedidos)
            resultados_run["greedy_temporal"] = {
                "custo": custo_total_particao(lotes_temporal),
                "espera": media(tempo_espera_particao(lotes_temporal)),
                "geracoes_convergencia": "",
            }

            lotes_sem = estrategia_sem_consolidacao(pedidos)
            resultados_run["sem_consolidacao"] = {
                "custo": custo_total_particao(lotes_sem),
                "espera": media(tempo_espera_particao(lotes_sem)),
                "geracoes_convergencia": "",
            }

            for estrategia in TODAS_ESTRATEGIAS:
                r = resultados_run[estrategia]
                linhas_csv.append(
                    {
                        "instancia_n": n,
                        "run": run,
                        "seed": seed,
                        "estrategia": estrategia,
                        "custo_total": r["custo"],
                        "custo_medio_por_comprador": r["custo"] / n,
                        "espera_media_dias": r["espera"],
                        "geracoes_convergencia": r["geracoes_convergencia"],
                    }
                )

        print(f"n={n}: v4.1 concluida ({N_RUNS} instancias pareadas x 7 estrategias)")

    caminho_csv = os.path.join(DIR_RESULTADOS, "oe1_execucoes-v4_1-pareado.csv")
    with open(caminho_csv, "w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(linhas_csv[0].keys()))
        writer.writeheader()
        writer.writerows(linhas_csv)
    print(f"CSV salvo em {caminho_csv}")

    gravar_taxa_exclusao(taxa_exclusao)
    gerar_grafico_pareto(pontos_pareto)
    tabela = gerar_tabela_resumo(linhas_csv)
    return tabela


def gravar_taxa_exclusao(taxa_exclusao):
    """Fracao media de pedidos que caiu no lote 'nao otimizado' (abaixo do
    limiar_segmento), por n -- pra documentar ate que ponto o pre-filtro
    efetivamente deixa algo pro AG otimizar em cada tamanho de instancia."""
    resumo = {str(n): media(valores) for n, valores in taxa_exclusao.items()}
    caminho = os.path.join(DIR_RESULTADOS, "oe1_v4_1_taxa_exclusao.json")
    with open(caminho, "w") as f:
        json.dump(resumo, f, indent=2)
    print(f"Taxa media de exclusao (pedidos fora do roteamento do AG) salva em {caminho}: {resumo}")


def gerar_grafico_pareto(pontos_pareto):
    fig, axes = plt.subplots(1, 3, figsize=(16, 5), dpi=150)
    fig.patch.set_facecolor("#0f172a")
    cores = {
        "kmeans_ga_v4_1": "#eab308",
        "kmeans_ga_adaptativo": "#a855f7",
        "kmeans_ga": "#22c55e",
        "ag_direto": "#f97316",
    }

    for ax, n in zip(axes, TAMANHOS_INSTANCIA):
        ax.set_facecolor("#0f172a")
        for estrategia, cor in cores.items():
            pontos = pontos_pareto[n][estrategia]
            if not pontos:
                continue
            xs, ys = zip(*pontos)
            ax.scatter(xs, ys, s=8, color=cor, alpha=0.4, label=estrategia)
        ax.set_title(f"n={n} -- fronteiras de Pareto (30 execucoes)", color="white", fontsize=10)
        ax.set_xlabel("Custo/comprador (R$)", color="white")
        ax.set_ylabel("Espera media (dias)", color="white")
        ax.tick_params(colors="white")
        ax.legend(facecolor="#1e293b", labelcolor="white", fontsize=7)
        for spine in ax.spines.values():
            spine.set_visible(False)

    caminho = os.path.join(DIR_DOCS, "oe1-pareto-v4_1.png")
    fig.tight_layout()
    fig.savefig(caminho, facecolor=fig.get_facecolor())
    print(f"Grafico da fronteira de Pareto salvo em {caminho}")


def gerar_tabela_resumo(linhas):
    agregados = {}
    for n in TAMANHOS_INSTANCIA:
        agregados[n] = {}
        for estrategia in TODAS_ESTRATEGIAS:
            subset = [l for l in linhas if l["instancia_n"] == n and l["estrategia"] == estrategia]
            custos = [l["custo_medio_por_comprador"] for l in subset]
            esperas = [l["espera_media_dias"] for l in subset]
            agregados[n][estrategia] = {
                "custo_media": media(custos),
                "custo_dp": desvio(custos),
                "espera_media": media(esperas),
                "espera_dp": desvio(esperas),
            }

    comparacoes = ESTRATEGIAS_BASELINE + ("kmeans_ga", "kmeans_ga_adaptativo", "ag_direto")
    pareado = {}
    for n in TAMANHOS_INSTANCIA:
        por_run = {}
        for l in linhas:
            if l["instancia_n"] != n:
                continue
            por_run.setdefault(l["run"], {})[l["estrategia"]] = l["custo_medio_por_comprador"]
        pareado[n] = {}
        for comparado in comparacoes:
            deltas = [
                dados[comparado] - dados["kmeans_ga_v4_1"]
                for dados in por_run.values()
                if comparado in dados and "kmeans_ga_v4_1" in dados
            ]
            pareado[n][comparado] = {"delta_media": media(deltas), "delta_dp": desvio(deltas)}

    linhas_md = [
        "# OE1 -- tabela resumo v4.1 (limiar como regra de negocio fixa por periodo, pre-filtro)",
        "",
        f"limiar_segmento por periodo: {LIMIAR_SEGMENTO_POR_PERIODO} (premissa fornecida pelo",
        "autor -- ver PARAMETROS.md, secao v4.1). m e limiar_fracao (greedy_volume)",
        "reusados da v3, igual na v4.",
        "",
        "## Custo medio por comprador (R$) -- 7 estrategias",
        "",
        "| n | kmeans_ga_v4_1 | kmeans_ga_adaptativo (v4) | kmeans_ga (v3) | ag_direto | greedy_volume | greedy_temporal | sem_consolidacao |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for n in TAMANHOS_INSTANCIA:
        a = agregados[n]
        linhas_md.append(
            "| {n} | {v41} | {adapt} | {ga} | {direto} | {vol} | {temp} | {sem} |".format(
                n=n,
                v41=f"{a['kmeans_ga_v4_1']['custo_media']:.2f} (dp {a['kmeans_ga_v4_1']['custo_dp']:.2f})",
                adapt=f"{a['kmeans_ga_adaptativo']['custo_media']:.2f} (dp {a['kmeans_ga_adaptativo']['custo_dp']:.2f})",
                ga=f"{a['kmeans_ga']['custo_media']:.2f} (dp {a['kmeans_ga']['custo_dp']:.2f})",
                direto=f"{a['ag_direto']['custo_media']:.2f} (dp {a['ag_direto']['custo_dp']:.2f})",
                vol=f"{a['greedy_volume']['custo_media']:.2f} (dp {a['greedy_volume']['custo_dp']:.2f})",
                temp=f"{a['greedy_temporal']['custo_media']:.2f} (dp {a['greedy_temporal']['custo_dp']:.2f})",
                sem=f"{a['sem_consolidacao']['custo_media']:.2f} (dp {a['sem_consolidacao']['custo_dp']:.2f})",
            )
        )

    linhas_md += [
        "",
        "## Tempo de espera medio por pedido (dias) -- 7 estrategias",
        "",
        "| n | kmeans_ga_v4_1 | kmeans_ga_adaptativo (v4) | kmeans_ga (v3) | ag_direto | greedy_volume | greedy_temporal | sem_consolidacao |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for n in TAMANHOS_INSTANCIA:
        a = agregados[n]
        linhas_md.append(
            "| {n} | {v41} | {adapt} | {ga} | {direto} | {vol} | {temp} | {sem} |".format(
                n=n,
                v41=f"{a['kmeans_ga_v4_1']['espera_media']:.2f} (dp {a['kmeans_ga_v4_1']['espera_dp']:.2f})",
                adapt=f"{a['kmeans_ga_adaptativo']['espera_media']:.2f} (dp {a['kmeans_ga_adaptativo']['espera_dp']:.2f})",
                ga=f"{a['kmeans_ga']['espera_media']:.2f} (dp {a['kmeans_ga']['espera_dp']:.2f})",
                direto=f"{a['ag_direto']['espera_media']:.2f} (dp {a['ag_direto']['espera_dp']:.2f})",
                vol=f"{a['greedy_volume']['espera_media']:.2f} (dp {a['greedy_volume']['espera_dp']:.2f})",
                temp=f"{a['greedy_temporal']['espera_media']:.2f} (dp {a['greedy_temporal']['espera_dp']:.2f})",
                sem=f"{a['sem_consolidacao']['espera_media']:.2f} (dp {a['sem_consolidacao']['espera_dp']:.2f})",
            )
        )

    linhas_md += [
        "",
        "## Reducao de custo de kmeans_ga_v4_1 vs cada estrategia -- diferenca PAREADA (mesma instancia)",
        "",
        "| n | vs greedy_volume | vs greedy_temporal | vs sem_consolidacao | vs kmeans_ga (v3) | vs kmeans_ga_adaptativo (v4) | vs ag_direto |",
        "|---|---|---|---|---|---|---|",
    ]
    for n in TAMANHOS_INSTANCIA:
        celulas = []
        for comparado in comparacoes:
            d = pareado[n][comparado]
            base_media = agregados[n][comparado]["custo_media"]
            reducao_pct = d["delta_media"] / base_media * 100
            celulas.append(f"{reducao_pct:.1f}% (delta medio {d['delta_media']:.2f}, dp {d['delta_dp']:.2f})")
        linhas_md.append(f"| {n} | {celulas[0]} | {celulas[1]} | {celulas[2]} | {celulas[3]} | {celulas[4]} | {celulas[5]} |")

    texto = "\n".join(linhas_md) + "\n"
    caminho = os.path.join(DIR_DOCS, "oe1-tabela-resumo-v4_1.md")
    with open(caminho, "w") as f:
        f.write(texto)
    print(f"Tabela resumo salva em {caminho}")
    return texto


if __name__ == "__main__":
    print(rodar())
