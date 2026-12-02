"""Libro único de apuestas (ledger) de todas las estrategias del comité.

Cada fila = una apuesta a stake 1 (unidad) con columnas:
  fecha (día, sin hora), deporte, estrategia, mercado, clave (evento+mercado, para deduplicar entre estrategias),
  cuota (decimal), p_modelo (prob. justa estimada ex-ante/al cierre), ev (EV estimado por unidad = cuota*p_modelo-1),
  ev_tipo (de dónde sale el EV), gano (1/0/NaN si nulo), pnl (resultado realizado por unidad), fase ('pre' | 'ciego').

Fuentes (ver README de cada carpeta del comité):
  Fútbol  : tabla.pkl (Bet365 cierre vs Betfair/Pinnacle cierre sin margen) -> ev = valor sharp
  NBA r2  : nba2/apuestas_*.csv (apertura, cuota 1.914) -> ev = ev_close (CLV de línea pasado a prob. con sigma 17.6)
  NBA r1  : nba/apuestas_regla_final.csv (apertura, 1.91) -> ev = Phi(clv/17.6)*1.91-1 (misma conversión)
  NHL     : nhl_mlb/apuestas_supervivientes.csv (apertura, 1.91) -> ev = ev_imp
  Tenis   : tenis/picks_clv_test.csv (apertura x0.95) -> ev = cuota * p_cierre_justa - 1 (columna clv)
  Esports : esports/poly_h2h_clean.csv (precios Polymarket, margen Bet365 supuesto 7 %) -> regla |Elo-apertura|>0.05
"""
from __future__ import annotations
import os
import numpy as np
import pandas as pd
from scipy.stats import norm

COMITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TABLA_DEF = "/tmp/claude-0/-home-user/38a4373c-1e6e-580e-b798-10ea0fb1552a/scratchpad/tabla.pkl"
CIEGO_INI, CIEGO_FIN = pd.Timestamp("2025-07-01"), pd.Timestamp("2026-11-30")
SIG_T_NBA = 17.59687006744737  # nba2 meta.json: desviación (puntos - total de cierre)
COLS = ["fecha", "deporte", "estrategia", "mercado", "clave", "cuota", "p_modelo", "ev", "ev_tipo", "gano", "pnl", "fase"]

# Nº de configuraciones probadas por línea de investigación (para la penalización por búsqueda múltiple)
HIPOTESIS = {"Fútbol": 720, "NBA": 400, "NHL": 400, "Tenis": 9234, "Esports": 30}


def _fmt(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    f = pd.to_datetime(df["fecha"])
    if f.dt.tz is not None:
        f = f.dt.tz_localize(None)
    df["fecha"] = f.dt.normalize().astype("datetime64[ns]")
    if "fase" not in df:
        df["fase"] = np.where((df.fecha >= CIEGO_INI) & (df.fecha <= CIEGO_FIN), "ciego", "pre")
    return df[COLS].reset_index(drop=True)


# ----------------------------------------------------------------- fútbol
def reglas_futbol(T: pd.DataFrame) -> dict[str, pd.DataFrame]:
    """Reglas fijadas en rondas anteriores (cobertura/seleccion.py); no se optimiza nada aquí."""
    def aplicar(lados, ref, t, lo, hi, mercados=None):
        v = T["v_" + ref]
        m = T.lado.isin(lados) & (v >= t) & (v <= 0.30) & (T.cuota >= lo) & (T.cuota < hi)
        if mercados is not None:
            m &= T.mercado.isin(mercados)
        s = T[m].assign(edge=v[m])
        return s.sort_values("edge", ascending=False).drop_duplicates(["partido", "mercado"])
    return {
        # núcleo: empate con valor sharp >= 0, cuota 2.0-4.5 (superviviente robusto)
        "F_EMPATE": aplicar(["D"], "sharp", 0.0, 2.0, 4.5, ["1X2"]),
        # hándicap asiático con valor sharp >= 0 (componente del superviviente D+AHH+AHA sharp 0.0 1.5-4.5)
        "F_AH": aplicar(["AHH", "AHA"], "sharp", 0.0, 1.5, 4.5, ["AH"]),
        # regla R (refinada): 1X2 + AH, valor sharp >= -1 %, cuota 1.5-4.5
        "F_R": aplicar(["H", "D", "A", "AHH", "AHA"], "sharp", -0.01, 1.5, 4.5),
        # pata de baja varianza (para el análisis de días verdes): favorito 1X2 cuota < 1.5, valor >= -2 % (casi justo)
        "F_FAV": aplicar(["H", "A"], "sharp", -0.02, 1.01, 1.5, ["1X2"]),
    }


def cargar_futbol(tabla: str) -> pd.DataFrame:
    if not os.path.exists(tabla):
        raise FileNotFoundError(f"{tabla} no existe: python3 {COMITE}/cobertura/construir_tabla.py /tmp/claude-0/fd {tabla}")
    T = pd.read_pickle(tabla)
    out = []
    for nom, s in reglas_futbol(T).items():
        out.append(pd.DataFrame(dict(
            fecha=s.fecha, deporte="Fútbol", estrategia=nom, mercado=s.mercado + "_" + s.lado,
            clave="FUT|" + s.partido + "|" + s.mercado, cuota=s.cuota, p_modelo=s.p_sharp,
            ev=s.cuota * s.p_sharp - 1, ev_tipo="valor_vs_cierre_sharp",
            gano=np.where(s.pl > 0, 1.0, np.where(s.pl < 0, 0.0, np.nan)), pnl=s.pl)))
    return _fmt(pd.concat(out))


# ----------------------------------------------------------------- NBA
def _nba2(path: str, nombre: str) -> pd.DataFrame:
    d = pd.read_csv(path)
    odds = 1 / (0.5 * 1.045)
    return _fmt(pd.DataFrame(dict(
        fecha=d.date, deporte="NBA", estrategia=nombre, mercado=d.market,
        clave="NBA|" + d.date + "|" + d.home_team + "|" + d.market, cuota=odds,
        p_modelo=(1 + d.ev_close) / odds, ev=d.ev_close, ev_tipo="clv_linea_a_prob",
        gano=np.where(d.pnl > 0, 1.0, np.where(d.pnl < 0, 0.0, np.nan)), pnl=d.pnl,
        fase=np.where(d.set == "VAL", "pre", "ciego"))))


def cargar_nba() -> pd.DataFrame:
    base = os.path.join(COMITE, "nba2")
    partes = [_nba2(os.path.join(base, f), n) for f, n in (
        ("apuestas_T_base_ridge_K1_forzado.csv", "NBA2_K1"),
        ("apuestas_T+S_base_ridge_K2_forzado.csv", "NBA2_K2"),
        ("apuestas_T+S_base_ridge_K3_forzado.csv", "NBA2_K3"))]
    a = pd.read_csv(os.path.join(COMITE, "nba", "apuestas_regla_final.csv"))
    p = norm.cdf(a.clv / SIG_T_NBA)
    partes.append(_fmt(pd.DataFrame(dict(
        fecha=a.date, deporte="NBA", estrategia="NBA1", mercado="total",
        clave="NBA|" + a.date + "|" + a.home_team + "|total", cuota=1.91, p_modelo=p, ev=p * 1.91 - 1,
        ev_tipo="clv_linea_a_prob", gano=np.where(a.push, np.nan, a.win), pnl=a.pnl, fase="ciego"))))
    return pd.concat(partes, ignore_index=True)


# ----------------------------------------------------------------- NHL
def cargar_nhl() -> pd.DataFrame:
    n = pd.read_csv(os.path.join(COMITE, "nhl_mlb", "apuestas_supervivientes.csv"))
    n["estrategia"] = "NHL_" + n.regla.str.split("_").str[0]
    return _fmt(pd.DataFrame(dict(
        fecha=n.date, deporte="NHL", estrategia=n.estrategia, mercado="total",
        clave="NHL|" + n.game_id + "|total", cuota=n.odds, p_modelo=(1 + n.ev_imp) / n.odds, ev=n.ev_imp,
        ev_tipo="clv_implicito", gano=np.where(n.push == 1, np.nan, n.win), pnl=n.pnl, fase="ciego")))


# ----------------------------------------------------------------- Tenis
def cargar_tenis() -> pd.DataFrame:
    t = pd.read_csv(os.path.join(COMITE, "tenis", "picks_clv_test.csv"))
    f = pd.to_datetime(t.t, utc=True, format="ISO8601").dt.tz_localize(None).dt.normalize()
    return _fmt(pd.DataFrame(dict(
        fecha=f, deporte="Tenis", estrategia="TENIS_CLV", mercado="ganador",
        clave="TEN|" + t.t + "|" + t.jugador, cuota=t.odds, p_modelo=t.p, ev=t.clv, ev_tipo="cuota_x_prob_cierre",
        gano=t.win.astype(float), pnl=np.where(t.win, t.odds - 1, -1.0), fase="ciego")))


# ----------------------------------------------------------------- Esports
def cargar_esports(umbral: float = 0.05, margen: float = 0.07) -> pd.DataFrame:
    e = pd.read_csv(os.path.join(COMITE, "esports", "poly_h2h_clean.csv"))
    e = e[e.po.notna() & e.pe.notna()].copy()
    d = e.pe - e.po
    e = e[d.abs() > umbral].copy()
    lado = np.sign(e.pe - e.po)
    p_ap = np.where(lado > 0, e.po, 1 - e.po); p_ci = np.where(lado > 0, e.pc, 1 - e.pc)
    odds = 1 / (p_ap * (1 + margen))
    win = np.where(lado > 0, e.y == 1, e.y == 0)
    f = pd.to_datetime(e.start, utc=True, format="ISO8601").dt.tz_localize(None).dt.normalize()
    return _fmt(pd.DataFrame(dict(
        fecha=f, deporte="Esports", estrategia="ESPORTS_ELO", mercado="ganador_serie", clave="ESP|" + e.match_id,
        cuota=odds, p_modelo=p_ci, ev=odds * p_ci - 1, ev_tipo="cuota_x_prob_cierre_sintetica",
        gano=win.astype(float), pnl=np.where(win, odds - 1, -1.0), fase="ciego")))


def construir_ledger(tabla: str = TABLA_DEF, con_futbol: bool = True) -> pd.DataFrame:
    partes = [cargar_nba(), cargar_nhl(), cargar_tenis(), cargar_esports()]
    if con_futbol:
        partes.insert(0, cargar_futbol(tabla))
    L = pd.concat(partes, ignore_index=True)
    L = L[L.fecha <= CIEGO_FIN + pd.Timedelta(days=2)]  # esports llega al 2-dic-2026
    return L.sort_values(["fecha", "estrategia"]).reset_index(drop=True)
