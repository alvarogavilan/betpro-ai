"""Motor común: liquidación AH (cuartos), estadísticas y criterio estricto TRAIN/CHOOSE/BLIND."""
import numpy as np, pandas as pd
def liq_ah(margen, linea, cuota):
    """margen = goles equipo − goles rival; linea = hándicap del equipo. Devuelve beneficio por 1 u."""
    margen = np.asarray(margen, float); linea = np.asarray(linea, float); cuota = np.asarray(cuota, float)
    q = np.round(linea * 4) % 2 == 1          # línea de cuarto
    def una(l):
        x = margen + l
        return np.where(x > 0, cuota - 1, np.where(x < 0, -1.0, 0.0))
    return np.where(q, 0.5 * una(linea - 0.25) + 0.5 * una(linea + 0.25), una(linea))
def st(b):
    b = np.asarray(b, float); n = len(b)
    if n < 2: return n, float("nan"), float("nan")
    m = b.mean(); sd = b.std(ddof=1)
    return n, m, (m / sd * np.sqrt(n) if sd > 0 else 0.0)
def evaluar(nombre, familia, tramo, pnl, filas, nmin=(30, 15)):
    """tramo: serie 'T','C','B'. Devuelve dict con las tres ventanas y si pasa."""
    out = dict(familia=familia, variante=nombre)
    for t in "TCB":
        n, m, z = st(pnl[(tramo == t) & filas])
        out[t + "_n"], out[t + "_roi"], out[t + "_z"] = n, m, z
    out["pasa_TC"] = (out["T_n"] >= nmin[0] and out["C_n"] >= nmin[1] and out["T_z"] > 1 and out["C_z"] > 1)
    out["aprobada"] = bool(out["pasa_TC"] and out["B_n"] >= 80 and out["B_roi"] > 0 and out["B_z"] > 1.65)
    return out
def informe(res, titulo, fichero):
    df = pd.DataFrame(res)
    df.to_csv(fichero, index=False)
    lin = [f"=== {titulo}: {len(df)} variantes, {df.familia.nunique()} familias; pasan TRAIN+CHOOSE: {int(df.pasa_TC.sum())}; APROBADAS: {int(df.aprobada.sum())}"]
    for _, r in df[df.pasa_TC].iterrows():
        lin.append(f"  {r.familia} | {r.variante}: T {r.T_roi:+.1%} n{r.T_n} z{r.T_z:+.2f} | C {r.C_roi:+.1%} n{r.C_n} z{r.C_z:+.2f} | BLIND {r.B_roi:+.1%} n{r.B_n} z{r.B_z:+.2f} {'APROBADA' if r.aprobada else ''}")
    best = df.sort_values("T_z").tail(3)
    lin.append("  (mejores por z TRAIN): " + "; ".join(f"{r.variante} T{r.T_roi:+.1%}/C{r.C_roi:+.1%}/B{r.B_roi:+.1%}" for _, r in best.iterrows()))
    s = "\n".join(lin); print(s); return s
