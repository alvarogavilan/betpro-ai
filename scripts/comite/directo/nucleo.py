"""Núcleo: matrices partido x minuto y cuotas en directo simuladas.
Universo A: ligas con cuota O/U 2.5 Bet365 (football-data) -> lambda mercado = K * lambda prepartido.
Universo B: todas las ligas; 'mercado' = modelo prepartido de liga+equipos (Poisson, ajustado en aprendizaje).
Variantes de mercado en directo:
  ingenuo : lambda_rest = lambda_1T * RESTO[m]                      (no reacciona al marcador)
  estricto: lambda_rest = lambda_1T * RESTO[m] * F[k, m]            (F aprendido en aprendizaje: reacciona al marcador/minuto)
Cuota simulada = 1 / (P_mercado * 1.06)."""
import pickle, numpy as np, collections
from sklearn.linear_model import PoissonRegressor
APR, ELE = 20240630, 20250630      # aprendizaje <= APR ; elección (APR, ELE] ; ciego > ELE
MARGEN = 1.06
MINS = np.arange(5, 41)

def periodo(d): return np.where(d <= APR, 0, np.where(d <= ELE, 1, 2))

def cargar(pkl):
    B = pickle.load(open(pkl, "rb")); R = B["rows"]; ligas = B["ligas"]
    # validar emparejado de cuotas: solo ligas con >=60 % de partidos emparejados y Div modal
    tot = collections.Counter(r["li"] for r in R); con = collections.Counter(r["li"] for r in R if r["lamM"])
    divs = collections.defaultdict(collections.Counter)
    for r in R:
        if r["lamM"]: divs[r["li"]][r["fdDiv"]] += 1
    okL = {li: divs[li].most_common(1)[0][0] for li in con if con[li] / tot[li] >= 0.6}
    for r in R:
        if r["lamM"] and okL.get(r["li"]) != r["fdDiv"]: r["lamM"] = None
    R = [r for r in R if r["lgN"] >= 30 and r["nA"] >= 5 and r["nB"] >= 5]
    n = len(R); M1 = np.full((n, 10), 99, np.int16)
    for i, r in enumerate(R):
        for j, x in enumerate(r["m1"][:10]): M1[i, j] = x
    g = lambda k: np.array([r[k] if r[k] is not None else np.nan for r in R], float)
    D = dict(li=np.array([r["li"] for r in R]), d=np.array([r["d"] for r in R]), h=np.array([r["h"] for r in R]), a=np.array([r["a"] for r in R]),
             g1=g("g1"), gft=g("gft"), lg1=g("lg1"), lgG1=g("lgG1"), lgG=g("lgG"), r10=g("r10"), g10=g("g10"), gft20=g("gft20"),
             s1=g("s1"), sG1=g("sG1"), sN=g("sN"), lamM=g("lamM"), M1=M1, ligas=ligas)
    D["per"] = periodo(D["d"])
    D["sG1"] = np.where(D["sN"] >= 3, D["sG1"], D["g10"])
    D["s1"] = np.where(D["sN"] >= 3, D["s1"], D["r10"])
    # minuto 2ª parte del primer gol tras el descanso no hace falta; goles 1T por minuto:
    D["K"] = np.stack([(M1 <= m).sum(1) for m in range(0, 47)], 1)       # goles 1T hasta el minuto m (46 = fin 1T)
    return D

def resto_empirico(D, msk):
    m1 = D["M1"][msk]; m1 = m1[m1 < 99]
    return np.array([(m1 > m).mean() for m in range(0, 47)])

def ajustar(D):
    L = D["per"] == 0
    RESTO = resto_empirico(D, L)
    # Universo B: modelo prepartido de goles 1T (log-lineal) con liga y equipos
    X = np.column_stack([np.log(D["lgG1"] + .05), np.log(D["g10"] + .05), np.log(D["sG1"] + .05), np.log(D["gft20"] + .05)])
    ok = np.isfinite(X).all(1)
    pr = PoissonRegressor(alpha=1e-4, max_iter=300).fit(X[L & ok], D["g1"][L & ok])
    lamB = np.full(len(X), np.nan); lamB[ok] = pr.predict(X[ok])
    A = np.isfinite(D["lamM"])
    Kc = D["g1"][L & A].sum() / D["lamM"][L & A].sum()
    lamA = Kc * D["lamM"]
    # 2ª parte
    K2 = (D["gft"] - D["g1"])[L & A].sum() / D["lamM"][L & A].sum()
    K2B = (D["gft"] - D["g1"])[L & ok].sum() / lamB[L & ok].sum()
    return dict(RESTO=RESTO, lamA=lamA, lamB=lamB, K=Kc, K2=K2, K2B=K2B, coefB=pr.coef_.tolist(), A=A, B=ok)

def factor_F(D, lam, RESTO, msk, tipo="otro"):
    """F[k, m]: goles observados / esperados ingenuos en el estado (k, m), aprendizaje."""
    F = np.ones((4, 47))
    for m in range(0, 46):
        k = np.minimum(D["K"][:, m], 3)
        if tipo == "otro":
            y = D["g1"] - D["K"][:, m]; e = lam * RESTO[m]
        else:   # próximos 10 min
            if m + 10 > 45: continue
            y = D["K"][:, m + 10] - D["K"][:, m]; e = lam * (RESTO[m] - RESTO[m + 10])
        for kk in range(4):
            s = msk & (k == kk) & np.isfinite(e)
            if s.sum() >= 30 and e[s].sum() > 0: F[kk, m] = y[s].sum() / e[s].sum()
    # suavizado ligero en m
    Fs = F.copy()
    for kk in range(4):
        for m in range(2, 44): Fs[kk, m] = F[kk, m - 2:m + 3].mean()
    return Fs

def precios(lam, RESTO, F, m, k, mercado):
    """Probabilidad de mercado (antes del margen) para el estado (k, m)."""
    kk = np.minimum(k, 3); f = F[kk, m] if F is not None else 1.0
    if mercado == "otro1T":
        l = lam * RESTO[m] * f; return 1 - np.exp(-l)
    if mercado == "over15HT":   # solo con k=0 (con k=1 es igual a otro1T)
        l = lam * RESTO[m] * f; return 1 - np.exp(-l) * (1 + l)
    if mercado == "prox10":
        l = lam * (RESTO[m] - RESTO[m + 10]) * f; return 1 - np.exp(-l)
    raise ValueError

def resultado(D, m, mercado):
    k = D["K"][:, m]
    if mercado == "otro1T": return (D["g1"] > k).astype(float)
    if mercado == "over15HT": return (D["g1"] >= 2).astype(float)
    if mercado == "prox10": return (D["K"][:, m + 10] > k).astype(float)
