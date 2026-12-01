"""
Experimento OE1 v4 -- Passo OE1.1 (D-A): limiar de fechamento adaptativo por
segmento (hub, periodo), virando gene real do AG (ver PARAMETROS.md, secao
v4, e estrategias.py para o desenho completo).

Mudancas em relacao a v3:
  1. Nova 6a estrategia: kmeans_ga_adaptativo -- cromossomo expandido com um
     gene de limiar por segmento, penalidade de subutilizacao na funcao de
     custo (custo_total_particao_v4).
  2. kmeans_ga (v3), ag_direto, greedy_volume, greedy_temporal e
     sem_consolidacao continuam EXATAMENTE como em v3 -- "politicas fixas
     continuam como baseline de comparacao" (D-A). Nenhuma dessas funcoes
     foi alterada.
  3. m e limiar_fracao (greedy_volume) REUSADOS da v3 (ver
     docs/oe1-tabela-resumo-v3.md), NAO re-ajustados do zero -- decisao
     aprovada explicitamente: o objetivo da v4 e medir o efeito do limiar
     adaptativo, nao re-tunar parametros que a v3 ja fixou.
  4. 30 instancias pareadas por tamanho, mesmas seeds de avaliacao de
     sempre (OFFSET_SEED_AVALIACAO) -- todas as 6 estrategias rodam sobre a
     MESMA instancia em cada run.

Analise estatistica completa (IC 95%, Wilcoxon, ablacao, sensibilidade --
Passo OE1.2) fica em script separado, depois de aprovar este nucleo.

Uso:
    .venv/bin/python experimento_v4.py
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
    custo_total_particao,
    estrategia_ag_direto_nsga2,
    estrategia_greedy_temporal,
    estrategia_greedy_volume,
    estrategia_kmeans_ga_adaptativo,
    estrategia_kmeans_ga_nsga2,
    estrategia_sem_consolidacao,
    tempo_espera_particao,
)
from instancias import gerar_pedidos
from parametros import N_RUNS, OFFSET_SEED_AVALIACAO, TAMANHOS_INSTANCIA

RAIZ = os.path.dirname(os.path.abspath(__file__))
DIR_RESULTADOS = os.path.join(RAIZ, "resultados")
DIR_DOCS = os.path.join(RAIZ, "..", "..", "docs")

# m e limiar_fracao REUSADOS da v3 (docs/oe1-tabela-resumo-v3.md) -- nao
# re-ajustados do zero nesta versao (decisao aprovada: a v4 mede o efeito
# do limiar adaptativo, nao re-tuna o que a v3 ja fixou).
PARAMETROS_V3_POR_N = {
    10: {"m": 2, "limiar_fracao": 0.5},
    50: {"m": 2, "limiar_fracao": 1.0},
    200: {"m": 2, "limiar_fracao": 1.0},
}

ESTRATEGIAS_BASELINE = ("greedy_volume", "greedy_temporal", "sem_consolidacao")
ESTRATEGIAS_GA = ("kmeans_ga_adaptativo", "kmeans_ga", "ag_direto")
TODAS_ESTRATEGIAS = ESTRATEGIAS_GA + ESTRATEGIAS_BASELINE


def media(valores):
    return sum(valores) / len(valores)


def desvio(valores):
    m = media(valores)
    return (sum((v - m) ** 2 for v in valores) / len(valores)) ** 0.5


def gravar_metadados():
    try:
        commit_hash = (
            subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=RAIZ)
            .decode()
            .strip()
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
    }
    caminho = os.path.join(DIR_RESULTADOS, "oe1_v4_metadados.json")
    with open(caminho, "w") as f:
        json.dump(metadados, f, indent=2)
    print(f"Metadados salvos em {caminho}")


def rodar():
    os.makedirs(DIR_RESULTADOS, exist_ok=True)
    os.makedirs(DIR_DOCS, exist_ok=True)
    gravar_metadados()

    linhas_csv = []
    pontos_pareto = {n: {"kmeans_ga_adaptativo": [], "kmeans_ga": [], "ag_direto": []} for n in TAMANHOS_INSTANCIA}
    curvas_convergencia = {n: {"kmeans_ga_adaptativo": [], "kmeans_ga": [], "ag_direto": []} for n in TAMANHOS_INSTANCIA}
    limiares_adaptativos_escolhidos = {n: [] for n in TAMANHOS_INSTANCIA}

    for n in TAMANHOS_INSTANCIA:
        m = PARAMETROS_V3_POR_N[n]["m"]
        limiar_fracao = PARAMETROS_V3_POR_N[n]["limiar_fracao"]

        for run in range(N_RUNS):
            seed = n * 1000 + OFFSET_SEED_AVALIACAO + run
            pedidos = gerar_pedidos(n, seed=seed)  # instancia NOVA por run (pareado)

            resultados_run = {}

            frente_adapt, minimos_adapt, geracao_adapt = estrategia_kmeans_ga_adaptativo(pedidos, seed, m)
            pontos_pareto[n]["kmeans_ga_adaptativo"].extend(
                (p["custo"] / n, p["espera_media"]) for p in frente_adapt
            )
            curvas_convergencia[n]["kmeans_ga_adaptativo"].append(minimos_adapt)
            ponto_adapt = min(frente_adapt, key=lambda p: p["custo"])
            resultados_run["kmeans_ga_adaptativo"] = {
                "custo": ponto_adapt["custo"],
                "espera": ponto_adapt["espera_media"],
                "geracoes_convergencia": geracao_adapt,
            }
            limiares_adaptativos_escolhidos[n].append(ponto_adapt["limiares_por_segmento"])

            frente_ga, minimos_ga, geracao_ga = estrategia_kmeans_ga_nsga2(pedidos, seed, m)
            pontos_pareto[n]["kmeans_ga"].extend((p["custo"] / n, p["espera_media"]) for p in frente_ga)
            curvas_convergencia[n]["kmeans_ga"].append(minimos_ga)
            ponto_ga = min(frente_ga, key=lambda p: p["custo"])
            resultados_run["kmeans_ga"] = {
                "custo": ponto_ga["custo"],
                "espera": ponto_ga["espera_media"],
                "geracoes_convergencia": geracao_ga,
            }

            frente_direto, minimos_direto, geracao_direto = estrategia_ag_direto_nsga2(pedidos, seed)
            pontos_pareto[n]["ag_direto"].extend(
                (p["custo"] / n, p["espera_media"]) for p in frente_direto
            )
            curvas_convergencia[n]["ag_direto"].append(minimos_direto)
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

        print(f"n={n}: v4 concluida ({N_RUNS} instancias pareadas x 6 estrategias)")

    caminho_csv = os.path.join(DIR_RESULTADOS, "oe1_execucoes-v4-pareado.csv")
    with open(caminho_csv, "w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(linhas_csv[0].keys()))
        writer.writeheader()
        writer.writerows(linhas_csv)
    print(f"CSV salvo em {caminho_csv}")

    gravar_limiares_escolhidos(limiares_adaptativos_escolhidos)
    gerar_curva_convergencia(curvas_convergencia)
    gerar_grafico_pareto(pontos_pareto)
    tabela = gerar_tabela_resumo(linhas_csv)
    return tabela


def gravar_limiares_escolhidos(limiares_adaptativos_escolhidos):
    """Media dos limiares por segmento escolhidos pelo AG adaptativo, por n
    -- pra inspecionar se o AG de fato aprendeu limiares diferentes do fixo
    da v3 (ou convergiu pro mesmo valor, o que tambem e um resultado honesto
    de reportar)."""
    resumo = {}
    for n, execucoes in limiares_adaptativos_escolhidos.items():
        segmentos = execucoes[0].keys()
        resumo[str(n)] = {
            f"{hub}/{periodo}": media([exec_[(hub, periodo)] for exec_ in execucoes])
            for (hub, periodo) in segmentos
        }
    caminho = os.path.join(DIR_RESULTADOS, "oe1_v4_limiares_adaptativos.json")
    with open(caminho, "w") as f:
        json.dump(resumo, f, indent=2)
    print(f"Limiares adaptativos medios (por segmento) salvos em {caminho}")


def gerar_curva_convergencia(curvas_convergencia):
    fig, (ax1, ax2, ax3) = plt.subplots(1, 3, figsize=(16, 5), dpi=150)
    fig.patch.set_facecolor("#0f172a")
    cores = {10: "#60a5fa", 50: "#22c55e", 200: "#f97316"}

    for ax, estrategia, titulo in (
        (ax1, "kmeans_ga_adaptativo", "kmeans_ga_adaptativo (v4, limiar por segmento)"),
        (ax2, "kmeans_ga", "kmeans_ga (v3, limiar fixo)"),
        (ax3, "ag_direto", "ag_direto (NSGA-II, sem K-Means)"),
    ):
        ax.set_facecolor("#0f172a")
        for n, curvas in curvas_convergencia.items():
            serie = curvas[estrategia]
            comprimento = min(len(c) for c in serie)
            matriz = [c[:comprimento] for c in serie]
            media_por_geracao = [sum(col) / len(col) for col in zip(*matriz)]
            ax.plot(media_por_geracao, label=f"n={n}", color=cores.get(n, "white"))
        ax.set_title(titulo, color="white", fontsize=10)
        ax.set_xlabel("Geracao", color="white")
        ax.set_ylabel("Custo minimo na populacao (R$)", color="white")
        ax.tick_params(colors="white")
        ax.legend(facecolor="#1e293b", labelcolor="white")
        for spine in ax.spines.values():
            spine.set_visible(False)

    caminho = os.path.join(DIR_DOCS, "oe1-convergencia-ga-v4.png")
    fig.tight_layout()
    fig.savefig(caminho, facecolor=fig.get_facecolor())
    print(f"Curva de convergencia salva em {caminho}")


def gerar_grafico_pareto(pontos_pareto):
    fig, axes = plt.subplots(1, 3, figsize=(16, 5), dpi=150)
    fig.patch.set_facecolor("#0f172a")

    for ax, n in zip(axes, TAMANHOS_INSTANCIA):
        ax.set_facecolor("#0f172a")
        xs_adapt, ys_adapt = zip(*pontos_pareto[n]["kmeans_ga_adaptativo"])
        xs_ga, ys_ga = zip(*pontos_pareto[n]["kmeans_ga"])
        xs_direto, ys_direto = zip(*pontos_pareto[n]["ag_direto"])
        ax.scatter(xs_adapt, ys_adapt, s=8, color="#a855f7", alpha=0.4, label="kmeans_ga_adaptativo")
        ax.scatter(xs_ga, ys_ga, s=8, color="#22c55e", alpha=0.4, label="kmeans_ga (v3)")
        ax.scatter(xs_direto, ys_direto, s=8, color="#f97316", alpha=0.4, label="ag_direto")
        ax.set_title(f"n={n} -- fronteiras de Pareto (30 execucoes)", color="white", fontsize=10)
        ax.set_xlabel("Custo/comprador (R$)", color="white")
        ax.set_ylabel("Espera media (dias)", color="white")
        ax.tick_params(colors="white")
        ax.legend(facecolor="#1e293b", labelcolor="white", fontsize=8)
        for spine in ax.spines.values():
            spine.set_visible(False)

    caminho = os.path.join(DIR_DOCS, "oe1-pareto-v4.png")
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

    # Diferencas PAREADAS (mesma instancia/run) entre kmeans_ga_adaptativo e
    # cada uma das outras estrategias (baselines fixas + kmeans_ga v3 +
    # ag_direto) -- a comparacao que importa pra D-A e "o adaptativo supera
    # o fixo?", nao so "supera as baselines originais?".
    comparacoes = ESTRATEGIAS_BASELINE + ("kmeans_ga", "ag_direto")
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
                dados[comparado] - dados["kmeans_ga_adaptativo"]
                for dados in por_run.values()
                if comparado in dados and "kmeans_ga_adaptativo" in dados
            ]
            pareado[n][comparado] = {"delta_media": media(deltas), "delta_dp": desvio(deltas)}

    linhas_md = [
        "# OE1 -- tabela resumo v4 (30 instancias pareadas por tamanho, limiar adaptativo por segmento)",
        "",
        "m e limiar_fracao (greedy_volume) REUSADOS da v3 (nao re-ajustados",
        "nesta versao -- decisao aprovada: a v4 mede o efeito do limiar",
        "adaptativo, nao re-tuna o que a v3 ja fixou):",
        "",
    ]
    for n in TAMANHOS_INSTANCIA:
        p = PARAMETROS_V3_POR_N[n]
        linhas_md.append(f"- n={n}: m={p['m']}, limiar_fracao (greedy_volume)={p['limiar_fracao']}")

    linhas_md += [
        "",
        "Para kmeans_ga_adaptativo, kmeans_ga e ag_direto, cada execucao e o",
        "PONTO DE MENOR CUSTO da fronteira de Pareto NSGA-II daquela execucao",
        "(mesma regra da v3) -- o tempo de espera reportado e o DESSE MESMO",
        "ponto. Fronteiras completas em docs/oe1-pareto-v4.png. Limiares",
        "adaptativos medios escolhidos por segmento em",
        "resultados/oe1_v4_limiares_adaptativos.json.",
        "",
        "## Custo medio por comprador (R$) -- 6 estrategias",
        "",
        "| n | kmeans_ga_adaptativo | kmeans_ga (v3) | ag_direto | greedy_volume | greedy_temporal | sem_consolidacao |",
        "|---|---|---|---|---|---|---|",
    ]
    for n in TAMANHOS_INSTANCIA:
        a = agregados[n]
        linhas_md.append(
            "| {n} | {adapt} | {ga} | {direto} | {vol} | {temp} | {sem} |".format(
                n=n,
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
        "## Tempo de espera medio por pedido (dias) -- 6 estrategias",
        "",
        "| n | kmeans_ga_adaptativo | kmeans_ga (v3) | ag_direto | greedy_volume | greedy_temporal | sem_consolidacao |",
        "|---|---|---|---|---|---|---|",
    ]
    for n in TAMANHOS_INSTANCIA:
        a = agregados[n]
        linhas_md.append(
            "| {n} | {adapt} | {ga} | {direto} | {vol} | {temp} | {sem} |".format(
                n=n,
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
        "## Reducao de custo de kmeans_ga_adaptativo vs cada estrategia -- diferenca PAREADA (mesma instancia)",
        "",
        "| n | vs greedy_volume | vs greedy_temporal | vs sem_consolidacao | vs kmeans_ga (v3, fixo) | vs ag_direto |",
        "|---|---|---|---|---|---|",
    ]
    for n in TAMANHOS_INSTANCIA:
        celulas = []
        for comparado in comparacoes:
            d = pareado[n][comparado]
            base_media = agregados[n][comparado]["custo_media"]
            reducao_pct = d["delta_media"] / base_media * 100
            celulas.append(f"{reducao_pct:.1f}% (delta medio {d['delta_media']:.2f}, dp {d['delta_dp']:.2f})")
        linhas_md.append(f"| {n} | {celulas[0]} | {celulas[1]} | {celulas[2]} | {celulas[3]} | {celulas[4]} |")

    texto = "\n".join(linhas_md) + "\n"
    caminho = os.path.join(DIR_DOCS, "oe1-tabela-resumo-v4.md")
    with open(caminho, "w") as f:
        f.write(texto)
    print(f"Tabela resumo salva em {caminho}")
    return texto


if __name__ == "__main__":
    print(rodar())
