#!/usr/bin/env python3
"""Arnés de backtest de la cartera multi-deporte del comité (ronda 3).

Uso (desde cualquier carpeta):
  python3 backtest.py ledger      [--tabla tabla.pkl]           -> resultados/ledger.csv.gz (libro único de apuestas)
  python3 backtest.py estrategias [--tabla ...]                 -> métricas a stake plano + edge encogido por estrategia
  python3 backtest.py comparar    [--tabla ...]                 -> carteras x esquemas de stake (walk-forward mensual)
  python3 backtest.py verdes                                    -> tablas analíticas días verdes vs crecimiento
  python3 backtest.py montecarlo  [--cartera Robusta --esquema kelly]
  python3 backtest.py resumen                                   -> regla recomendada (stakes en % y €) + MC -> resultados/resumen.json
  python3 backtest.py todo                                      -> todo lo anterior + resultados/resumen.json
Opciones: --capital 400 --cap-dia 0.10 --cap-apuesta 0.02 --lam 0.25 --sims 4000 --sin-pre (walk-forward sin datos pre-ciego)
"""
from __future__ import annotations
import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import numpy as np
import pandas as pd
from metodo import bayes, datos, metricas, verdes, montecarlo
from metodo.apuestas import simular, edges_hasta, PATAS_VERDES

AQUI = os.path.dirname(os.path.abspath(__file__))
RES = os.path.join(AQUI, "resultados")
INI, FIN = "2025-08-01", "2026-11-30"

CARTERAS = {
    # lo más sólido: valor de empate en fútbol + NBA por CLV (r2 K2 y r1, sin duplicar partidos)
    "Nucleo": ["F_EMPATE", "NBA2_K2", "NBA1"],
    # + hándicap asiático con valor y NHL (edge pequeño)
    "Robusta": ["F_EMPATE", "F_AH", "NBA2_K2", "NBA1", "NHL_R1", "NHL_R2"],
    # + especulativas (tenis CLV, esports Elo) -> Kelly decide cuánto (con su edge encogido)
    "Amplia": ["F_EMPATE", "F_AH", "NBA2_K2", "NBA1", "NHL_R1", "NHL_R2", "TENIS_CLV", "ESPORTS_ELO"],
    # variante con la regla R de fútbol (1X2+AH, valor >= -1 %) en vez de empate+AH
    "Amplia_R": ["F_R", "NBA2_K2", "NBA1", "NHL_R1", "NHL_R2", "TENIS_CLV", "ESPORTS_ELO"],
    # cartera "verde": Robusta + favoritos de cuota < 1.5 casi justos (patas de baja varianza)
    "Robusta+FAV": ["F_EMPATE", "F_AH", "NBA2_K2", "NBA1", "NHL_R1", "NHL_R2", "F_FAV"],
}
ESQUEMAS = [("plano_1pct", "plano", 0.25), ("edge", "edge", 0.25), ("kelly_1_4", "kelly", 0.25),
            ("kelly_1_2", "kelly", 0.5), ("kelly_1", "kelly", 1.0), ("kelly_1_2_norm_dia", "kelly_norm", 0.5),
            ("verde_1_4K+FAV", "verde", 0.25)]


def _json(obj, nombre):
    os.makedirs(RES, exist_ok=True)
    with open(os.path.join(RES, nombre), "w") as fh:
        json.dump(obj, fh, ensure_ascii=False, indent=1, default=str)


def cargar(args) -> pd.DataFrame:
    p = os.path.join(RES, "ledger.csv.gz")
    if getattr(args, "rehacer", False) or not os.path.exists(p):
        L = datos.construir_ledger(args.tabla)
        os.makedirs(RES, exist_ok=True)
        L.to_csv(p, index=False, compression="gzip")
    L = pd.read_csv(p, parse_dates=["fecha"])
    return L


def pool_tau() -> dict:
    """Todos los candidatos evaluados a ciegas en rondas previas (ganadores y perdedores) -> tau por momentos."""
    C = datos.COMITE
    xs, ses, origen = [], [], []
    r = json.load(open(os.path.join(C, "cobertura", "resultados.json")))
    for x in r["test_todos_supervivientes"]:
        if x["z"]:
            xs.append(x["roi"] / 100); ses.append(abs(x["roi"] / x["z"]) / 100); origen.append("futbol")
    r = json.load(open(os.path.join(C, "nba2", "resumen_final.json")))
    for f in r["frontera"]:
        for s in ("2025-26", "2026-27"):
            xs.append(f[f"{s}_roi"] / 100); ses.append(f[f"{s}_se"] / 100); origen.append("nba2")
    r = json.load(open(os.path.join(C, "nhl_mlb", "supervivientes.json")))
    for k, v in r.items():
        for s in ("test_ciego_2025_26", "extra_2026_27"):
            if s in v:
                xs.append(v[s]["roi"] / 100); ses.append(v[s]["se"] / 100); origen.append("nhl")
    r = json.load(open(os.path.join(C, "tenis", "resultados_clv.json")))
    for k, v in r.items():
        t = v["test"]["a_apertura_x0.95"]; xs.append(t["roi"] / 100); ses.append(t["se"] / 100); origen.append("tenis")
    xs.append(0.068); ses.append(0.095); origen.append("esports")  # odds_salida.txt: regla Elo-apertura>0.05, m7 %
    tau = bayes.tau_momentos(xs, ses)
    return dict(tau=tau, n=len(xs), tau_bruto=float(np.sqrt(max(np.mean(np.square(xs) - np.square(ses)), 0))),
                por_origen={o: int(origen.count(o)) for o in set(origen)})


def cmd_estrategias(args, L):
    P = pool_tau()
    filas = {}
    for s, g in L[L.fase == "ciego"].groupby("estrategia"):
        g = g[(g.fecha >= INI) & (g.fecha <= FIN)] if s != "ESPORTS_ELO" else g
        dep = g.deporte.iloc[0]
        gt = L[L.estrategia == s] if not args.sin_pre else g   # evidencia total = pre-ciego + ciego
        e_tau = bayes.edge_estrategia(gt, datos.HIPOTESIS[dep], P["tau"])
        e_solo_real = bayes.edge_estrategia(gt, datos.HIPOTESIS[dep], P["tau"], usar_ev=False)
        e_mod = bayes.edge_estrategia(gt, 10, P["tau"])  # sensibilidad: sin penalización por búsqueda (pi=0.5)
        d = g.assign(pnl_eur=g.pnl).groupby("fecha").pnl_eur.sum()
        m = metricas.resumen(d, 0.0)
        filas[s] = dict(deporte=dep, n=len(g), cuota_media=round(g.cuota.mean(), 2), acierto_pct=round(100 * (g.pnl > 0).mean(), 1),
                        roi_pct=round(100 * g.pnl.mean(), 2), se_roi_pct=round(100 * bayes.evidencia(g)["se_roi"], 2),
                        ev_proxy_pct=round(100 * g.ev.mean(), 2), H=datos.HIPOTESIS[dep], pi_prior=e_tau["pi_prior"],
                        edge_encogido_pct=round(100 * e_tau["edge"], 2), edge_sd_pct=round(100 * e_tau["edge_sd"], 2),
                        p_real=e_tau["p_real"], edge_moderado_pi05_pct=round(100 * e_mod["edge"], 2),
                        n_evidencia_total=int(len(gt)), edge_encogido_solo_realizado_pct=round(100 * e_solo_real["edge"], 2),
                        kelly_1_4_pct_bankroll=round(100 * bayes.kelly_fraccion(e_tau["edge"], g.cuota.median()), 2),
                        dias_con_apuesta=m["dias_con_apuesta"], pct_dias_verdes=m["pct_dias_verdes"],
                        pct_meses_verdes=m["pct_meses_verdes"], meses=m["meses"], max_dd_u=m["max_drawdown"],
                        racha_roja_dias=m["racha_roja_max_dias"], desde=str(g.fecha.min().date()), hasta=str(g.fecha.max().date()))
    out = dict(tau_pool=P, estrategias=filas)
    _json(out, "estrategias.json")
    df = pd.DataFrame(filas).T
    print(f"tau (momentos, {P['n']} candidatos ciegos) = {P['tau']:.4f} (bruto {P['tau_bruto']:.4f}) {P['por_origen']}")
    print(df[["n", "n_evidencia_total", "cuota_media", "roi_pct", "se_roi_pct", "ev_proxy_pct", "pi_prior", "edge_encogido_pct", "p_real", "edge_moderado_pi05_pct",
              "kelly_1_4_pct_bankroll", "pct_dias_verdes", "pct_meses_verdes", "max_dd_u"]].to_string())
    return out


def edges_exante(L, est, tau, usar_pre=True) -> tuple[dict, dict]:
    """Edges para evaluar ex-ante: encogidos; para las patas 'verdes' (sin edge propio) se usa su EV-proxy medio (coste real)."""
    ef = edges_hasta(L, est, None, tau, usar_pre)
    e = {s: v["edge"] for s, v in ef.items()}
    for s in est:
        if s in PATAS_VERDES:
            e[s] = float(L.loc[L.estrategia == s, "ev"].mean())
    return e, ef


def cmd_comparar(args, L):
    res = {}
    tau = pool_tau()["tau"] if args.tau is None else args.tau
    kw = dict(capital0=args.capital, cap_dia=args.cap_dia, cap_apuesta=args.cap_apuesta,
              usar_pre=not args.sin_pre, tau=tau, ini=INI, fin=FIN)
    for c, est in CARTERAS.items():
        e_ex, _ = edges_exante(L, est, tau, not args.sin_pre)
        for etiqueta, esq, lam in ESQUEMAS:
            if esq == "verde" and "F_FAV" not in est:
                continue
            if esq == "kelly_norm" and c not in ("Robusta", "Nucleo"):
                continue
            if esq != "verde" and "F_FAV" in est and esq != "plano":
                continue  # sin pata verde forzada, kelly/edge ignoran F_FAV (edge<0) -> idéntico a Robusta
            A, hist = simular(L, est, esq, lam=lam, **kw)
            d = A.groupby("fecha").pnl_eur.sum()
            m = metricas.resumen(d, args.capital, INI, FIN)
            m["apuestas"] = int(len(A)); m["stake_medio_eur"] = round(float(A.stake_eur.mean()), 2) if len(A) else 0
            m["volumen_eur"] = round(float(A.stake_eur.sum()), 0)
            m["yield_pct"] = round(100 * A.pnl_eur.sum() / max(A.stake_eur.sum(), 1e-9), 2)
            m["exposicion_media_dia_pct"] = round(100 * float(A.groupby("fecha").f_real.sum().mean()), 2) if len(A) else 0
            m["por_estrategia"] = {s: dict(n=int(len(g)), stake_eur=round(float(g.stake_eur.sum()), 1), pnl_eur=round(float(g.pnl_eur.sum()), 1))
                                   for s, g in A.groupby("estrategia")}
            m["edges_walk_forward"] = hist
            # evaluación EX-ANTE: mismos stakes relativos, resultados sorteados con los edges encogidos (quita la suerte del test)
            mc = montecarlo.parametrico(A, e_ex, args.capital, sims=1000, seed=7)
            m["exante"] = mc
            res[f"{c}|{etiqueta}"] = m
    _json(res, "comparar_sin_pre.json" if args.sin_pre else "comparar.json")
    cols = ["apuestas", "stake_medio_eur", "yield_pct", "beneficio", "pct_dias_verdes",
            "pct_semanas_verdes", "pct_meses_verdes", "max_drawdown_pct", "racha_roja_max_dias"]
    df = pd.DataFrame(res).T[cols]
    df["EXANTE_benef_mes_p50"] = [r["exante"]["beneficio_mensual_eur_p5_25_50_75_95"][2] for r in res.values()]
    df["EXANTE_benef_mes_medio"] = [r["exante"]["beneficio_mensual_medio_eur"] for r in res.values()]
    df["EXANTE_p_mes_verde"] = [r["exante"]["p_mes_verde_pct"] for r in res.values()]
    df["EXANTE_dias_verdes"] = [r["exante"]["pct_dias_verdes_medio"] for r in res.values()]
    df["EXANTE_dd_p95"] = [r["exante"]["max_drawdown_pct_p50_90_95_99"][2] for r in res.values()]
    df["EXANTE_p_perdidas_final"] = [r["exante"]["p_acabar_en_perdidas_pct"] for r in res.values()]
    print("REALIZADO (walk-forward, periodo ciego ago-2025..nov-2026) + EX-ANTE (MC con edges encogidos, mismos stakes):")
    print(df.to_string())
    return res


def cmd_verdes(args):
    out = dict(tabla=verdes.tabla_tradeoff(), patas_verdes=verdes.demo_patas_verdes(), direccion_kelly=verdes.demo_direccion_kelly(),
               volumen_necesario=verdes.tabla_volumen_necesario())
    _json(out, "verdes_analitico.json")
    print(pd.DataFrame(out["tabla"]).to_string())
    print(pd.DataFrame(out["patas_verdes"]).to_string())
    print(out["direccion_kelly"])
    print(pd.DataFrame(out["volumen_necesario"]).to_string())
    return out


def cmd_montecarlo(args, L):
    tau = pool_tau()["tau"] if args.tau is None else args.tau
    est = CARTERAS[args.cartera]
    e, ef = edges_exante(L, est, tau, not args.sin_pre)  # edges con TODA la historia (para operar desde hoy)
    # calendario de 12 meses (dic-2025 a nov-2026) con los stakes congelados de la regla recomendada
    A, _ = simular(L, est, args.esquema, capital0=args.capital, cap_dia=args.cap_dia, cap_apuesta=args.cap_apuesta,
                   lam=args.lam, edges_fijos=ef, ini="2025-12-01", fin="2026-11-30", min_eur=0.0)
    out = dict(cartera=args.cartera, esquema=args.esquema, lam=args.lam, cap_dia=args.cap_dia, cap_apuesta=args.cap_apuesta,
               edges_usados=e, detalle_edges=ef,
               stake_pct_por_estrategia={s: round(100 * float(g.f_real.median()), 3) for s, g in A.groupby("estrategia")},
               stake_eur_400_por_estrategia={s: round(float(g.f_real.median()) * args.capital, 2) for s, g in A.groupby("estrategia")},
               parametrico=montecarlo.parametrico(A, e, args.capital, args.sims),
               ventaja_nula=montecarlo.parametrico(A, e, args.capital, args.sims, edge_constante=0.0),
               solo_margen_menos2pct=montecarlo.parametrico(A, e, args.capital, args.sims, edge_constante=-0.02),
               edges_moderados_pi05=montecarlo.parametrico(A, {s: v["edge"] for s, v in edges_hasta(L, est, None, tau, not args.sin_pre, pi_fijo=0.5).items()}, args.capital, args.sims),
               bootstrap_semanas=montecarlo.bootstrap_semanas(A, e, args.capital, args.sims),
               apuestas_mes=round(len(A) / 12, 1),
               stake_medio_pct=round(100 * float(A.f_real.mean()), 3),
               exposicion_media_dia_pct=round(100 * float(A.groupby("fecha").f_real.sum().mean()), 2),
               ruina_kelly_fraccional={f"c={c}": {f"tocar_{int(100*x)}pct": round(100 * metricas.prob_ruina_kelly_fraccional(x, c), 2)
                                                  for x in (0.75, 0.5)} for c in (0.25, 0.5, 1.0)})
    _json(out, f"montecarlo_{args.cartera}_{args.esquema}_lam{args.lam}.json")
    print(json.dumps(out, ensure_ascii=False, indent=1))
    return out


def cmd_resumen(args, L):
    """Regla recomendada: cartera Robusta, Kelly fraccional sobre edge encogido (1/4 al inicio, 1/2 tras confirmar CLV)."""
    tau = pool_tau()["tau"] if args.tau is None else args.tau
    est = CARTERAS["Robusta"]
    e, ef = edges_exante(L, est, tau, not args.sin_pre)
    reglas = {}
    for s in est:
        g = L[(L.estrategia == s) & (L.fase == "ciego")]
        o = float(g.cuota.median())
        reglas[s] = dict(edge_encogido_pct=round(100 * e[s], 2), p_real=ef[s]["p_real"], cuota_tipica=round(o, 2),
                         **{f"stake_pct_{n}": round(100 * bayes.kelly_fraccion(e[s], o, lam), 3) for n, lam in (("1_4K", .25), ("1_2K", .5))},
                         **{f"stake_eur_400_{n}": round(4 * 100 * bayes.kelly_fraccion(e[s], o, lam), 2) for n, lam in (("1_4K", .25), ("1_2K", .5))})
    mc = {}
    for nombre in ("Robusta_kelly_lam0.25", "Robusta_kelly_lam0.5"):
        p = os.path.join(RES, f"montecarlo_{nombre}.json")
        if os.path.exists(p):
            r = json.load(open(p))
            mc[nombre] = {k: r[k] for k in ("parametrico", "edges_moderados_pi05", "bootstrap_semanas", "ventaja_nula", "solo_margen_menos2pct")}
    out = dict(cartera="Robusta", estrategias=est, tau=tau, reglas_stake=reglas,
               formula="stake = lam * edge_encogido / (cuota - 1) * bankroll; max 2 %/apuesta; max 10 %/día; lam=0.25 (fase 1) -> 0.5 (fase 2)",
               montecarlo=mc)
    _json(out, "resumen.json")
    print(json.dumps(reglas, ensure_ascii=False, indent=1))
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["ledger", "estrategias", "comparar", "verdes", "montecarlo", "resumen", "todo"])
    ap.add_argument("--tabla", default=datos.TABLA_DEF)
    ap.add_argument("--rehacer", action="store_true", help="reconstruir el ledger aunque exista")
    ap.add_argument("--capital", type=float, default=400.0)
    ap.add_argument("--cap-dia", type=float, default=0.10)
    ap.add_argument("--cap-apuesta", type=float, default=0.02)
    ap.add_argument("--lam", type=float, default=0.25)
    ap.add_argument("--tau", type=float, default=None)
    ap.add_argument("--sin-pre", action="store_true")
    ap.add_argument("--cartera", default="Robusta", choices=list(CARTERAS))
    ap.add_argument("--esquema", default="kelly", choices=["plano", "edge", "kelly", "verde", "kelly_norm"])
    ap.add_argument("--sims", type=int, default=4000)
    a = ap.parse_args(argv)
    if a.cmd == "verdes":
        return cmd_verdes(a)
    L = cargar(a)
    if a.cmd == "ledger":
        print(L.groupby(["estrategia", "fase"]).agg(n=("pnl", "size"), roi=("pnl", "mean"), ev=("ev", "mean")).round(4).to_string())
    elif a.cmd == "estrategias":
        cmd_estrategias(a, L)
    elif a.cmd == "comparar":
        cmd_comparar(a, L)
    elif a.cmd == "montecarlo":
        cmd_montecarlo(a, L)
    elif a.cmd == "resumen":
        cmd_resumen(a, L)
    elif a.cmd == "todo":
        cmd_verdes(a); cmd_estrategias(a, L); cmd_comparar(a, L)
        for c, esq, lam in (("Nucleo", "kelly", 0.5), ("Robusta", "kelly", 0.5), ("Robusta", "kelly", 0.25),
                            ("Amplia", "kelly", 0.5), ("Robusta", "plano", 0.25), ("Robusta+FAV", "verde", 0.5)):
            a.cartera, a.esquema, a.lam = c, esq, lam; cmd_montecarlo(a, L)
        cmd_resumen(a, L)


if __name__ == "__main__":
    main()
