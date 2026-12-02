"""Tests del arnés. Ejecutar: python3 -m pytest -q test_metodo.py   (o: python3 test_metodo.py)"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import numpy as np
import pandas as pd
from metodo import bayes, metricas, verdes, montecarlo
from metodo.apuestas import fracciones, simular


def _ledger(n=40, edge_ev=0.03, pnl=None, est="S1", dep="NBA", cuota=2.0, ini="2025-08-01"):
    f = pd.date_range(ini, periods=n, freq="D")
    pnl = np.tile([1.0, -1.0], n // 2) if pnl is None else np.asarray(pnl, float)
    return pd.DataFrame(dict(fecha=f, deporte=dep, estrategia=est, mercado="m", clave=[f"{est}|{i}" for i in range(n)],
                             cuota=cuota, p_modelo=0.5, ev=edge_ev, ev_tipo="clv_linea_a_prob", gano=(pnl > 0).astype(float),
                             pnl=pnl, fase="ciego"))


# ---------------------------------------------------------------- métricas
def test_max_drawdown():
    abs_dd, rel = metricas.max_drawdown([100, 120, 90, 130, 65])
    assert abs_dd == 65 and math.isclose(rel, 0.5)
    assert metricas.max_drawdown([100, 110, 120]) == (0.0, 0.0)


def test_racha_roja():
    assert metricas.racha_roja_max([1, -1, -2, 0, -1, -1, -1, 2]) == 3
    assert metricas.racha_roja_max([]) == 0


def test_resumen_basico():
    d = pd.Series([10.0, -5.0, 3.0, -1.0], index=pd.to_datetime(["2026-01-01", "2026-01-02", "2026-02-01", "2026-02-10"]))
    r = metricas.resumen(d, 100.0)
    assert r["pct_dias_verdes"] == 50.0 and r["meses"] == 2 and r["pct_meses_verdes"] == 100.0
    assert r["beneficio"] == 7.0 and r["max_drawdown"] == 5.0 and r["racha_roja_max_dias"] == 1


def test_ruina_kelly_fraccional():
    assert math.isclose(metricas.prob_ruina_kelly_fraccional(0.5, 1.0), 0.5)      # Kelly completo: P(mitad) = 1/2
    assert math.isclose(metricas.prob_ruina_kelly_fraccional(0.5, 0.5), 0.125)    # 1/2 Kelly: 0.5^3
    assert metricas.prob_ruina_kelly_fraccional(0.5, 2.0) == 1.0                  # 2x Kelly: ruina segura


# ---------------------------------------------------------------- bayes
def test_combinar_precision():
    x, se = bayes.combinar(0.10, 0.05, 0.02, 0.0, delta=0.01)
    # pesos 400 y 10000 -> casi todo el peso al proxy
    assert 0.02 < x < 0.03 and se < 0.01
    x2, se2 = bayes.combinar(0.10, 0.05, None, None)
    assert math.isclose(x2, 0.10) and math.isclose(se2, 0.05)


def test_posterior_encoge_y_es_monotona():
    a = bayes.posterior(0.05, 0.05, tau=0.02, pi1=0.5)["media"]
    b = bayes.posterior(0.05, 0.01, tau=0.02, pi1=0.5)["media"]
    assert 0 < a < b < 0.05                     # encoge hacia 0, menos cuanto más precisa la evidencia
    assert bayes.posterior(0.05, 0.01, 0.02, 0.1)["media"] < b   # más hipótesis probadas => más encogimiento
    assert bayes.posterior(-0.03, 0.01, 0.02, 0.5)["media"] < 0
    assert bayes.posterior(0.0, 0.02, 0.02, 0.5)["media"] == 0


def test_pi_slab():
    assert math.isclose(bayes.pi_slab(10), 0.5) and math.isclose(bayes.pi_slab(100), 0.25)
    assert bayes.pi_slab(10000) < bayes.pi_slab(1000) < bayes.pi_slab(100)


def test_tau_momentos():
    rng = np.random.default_rng(0)
    mu = rng.normal(0, 0.03, 4000); se = np.full(4000, 0.05)
    x = mu + rng.normal(0, se)
    assert abs(bayes.tau_momentos(x, se, 0.0, 1.0) - 0.03) < 0.006
    assert bayes.tau_momentos([0.0, 0.0], [0.1, 0.1]) == 0.01   # suelo


def test_kelly():
    assert math.isclose(bayes.kelly_fraccion(0.05, 2.0, 1.0), 0.05)
    assert math.isclose(bayes.kelly_fraccion(0.05, 3.5, 0.25), 0.005)
    assert bayes.kelly_fraccion(-0.01, 2.0) == 0.0


# ---------------------------------------------------------------- verdes
def test_p_verde_dia():
    assert math.isclose(verdes.p_verde_dia(1, 2.0, 0.0), 0.5)
    # 2 apuestas a 1.91: un 1-1 deja -0.09 -> verde solo si ganan las dos
    p = verdes.p_ganar(1.91, 0.0)
    assert math.isclose(verdes.p_verde_dia(2, 1.91, 0.0), p * p)
    # 3 apuestas a 1.91: basta 2 de 3
    assert math.isclose(verdes.p_verde_dia(3, 1.91, 0.0), 3 * p * p * (1 - p) + p ** 3)


def test_crecimiento_kelly_es_maximo():
    o, e = 2.5, 0.04
    fk = verdes.kelly(o, e)
    g = verdes.crecimiento_log(fk, o, e)
    assert g > verdes.crecimiento_log(fk * 0.5, o, e) and g > verdes.crecimiento_log(fk * 1.5, o, e)
    assert verdes.crecimiento_log(2 * fk * 1.05, o, e) < 0    # apostar > 2x Kelly => crecimiento negativo


def test_cartera_exacta_y_direccion_kelly():
    r = verdes.cartera_exacta([(2.0, 0.5, 0.1)])
    assert math.isclose(r["p_verde"], 0.5) and math.isclose(r["ev"], 0.0)
    d = verdes.demo_direccion_kelly()
    assert d["p_mes_verde_kelly_pct"] >= max(x["p_mes_verde_pct"] for x in d["barrido"]) - 0.05


def test_patas_verdes_suben_dias_y_bajan_crecimiento():
    d = verdes.demo_patas_verdes()
    assert d[1]["p_dia_verde_pct"] > d[0]["p_dia_verde_pct"]
    assert d[1]["crec_log_dia_bp"] < d[0]["crec_log_dia_bp"]


# ---------------------------------------------------------------- staking / backtest
def test_fracciones_topes_y_esquemas():
    dia = pd.DataFrame(dict(estrategia=["A"] * 20, cuota=[2.0] * 20))
    edges = {"A": {"edge": 0.10}}
    f = fracciones(dia, edges, "kelly", lam=1.0, cap_apuesta=0.02, cap_dia=0.10)
    assert math.isclose(f.sum(), 0.10) and (f <= 0.02 + 1e-12).all()
    assert (fracciones(dia, {"A": {"edge": -0.01}}, "kelly") == 0).all()
    assert np.allclose(fracciones(dia.head(3), edges, "plano", base=0.01), 0.01)
    fn = fracciones(dia.head(2), {"A": {"edge": 0.01}}, "kelly_norm", lam=0.5, objetivo_dia=0.02)
    assert math.isclose(fn.sum(), min(0.02, 3 * 2 * 0.005))


def test_simular_walk_forward_sin_mirar_futuro():
    # mes 1: estrategia pierde siempre; mes 2: gana siempre. El edge del mes 1 no puede conocer el mes 2.
    L = pd.concat([_ledger(31, 0.0, [-1.0] * 31, ini="2025-08-01"), _ledger(30, 0.0, [1.0] * 30, ini="2025-09-01")])
    L["clave"] = [f"k{i}" for i in range(len(L))]
    A, hist = simular(L, ["S1"], "kelly", capital0=100, ini="2025-08-01", fin="2025-09-30", usar_pre=False, min_eur=0)
    assert hist["2025-08"]["S1"] == 0.0             # sin datos previos => edge 0 => no apuesta
    assert hist["2025-09"]["S1"] <= 0.0             # solo ve el agosto perdedor
    assert len(A) == 0


def test_simular_capital_compuesto_y_deduplicado():
    L = _ledger(10, 0.05, [1.0] * 10)
    L2 = L.assign(estrategia="S2")                      # mismas claves -> se apuesta una sola vez
    LL = pd.concat([L, L2])
    edges = {"S1": {"edge": 0.05}, "S2": {"edge": 0.05}}
    A, _ = simular(LL, ["S1", "S2"], "plano", capital0=100, edges_fijos=edges, ini="2025-08-01", fin="2025-08-31",
                   base=0.01, min_eur=0)
    assert len(A) == 10
    # capital compuesto: cada día gana 1 % del capital (redondeo a 0,10 €)
    assert A.stake_eur.iloc[-1] >= A.stake_eur.iloc[0]
    assert math.isclose(A.pnl_eur.sum(), A.stake_eur.sum())


def test_montecarlo_parametrico_coherente():
    A = _ledger(200, 0.0).assign(f_real=0.01, cuota=2.0)
    r0 = montecarlo.parametrico(A, {"S1": 0.0}, 100, sims=3000, seed=3)
    r1 = montecarlo.parametrico(A, {"S1": 0.10}, 100, sims=3000, seed=3)
    assert abs(r0["beneficio_mensual_medio_eur"]) < 0.6
    assert r1["beneficio_mensual_medio_eur"] > 2 and r1["p_mes_verde_pct"] > r0["p_mes_verde_pct"]
    assert 0 <= r1["p_caer_25pct"] <= 100


if __name__ == "__main__":
    fallos = 0
    for k, fn in list(globals().items()):
        if k.startswith("test_") and callable(fn):
            try:
                fn(); print("OK  ", k)
            except AssertionError as ex:
                fallos += 1; print("FALLO", k, ex)
    sys.exit(1 if fallos else 0)
