import sys, numpy as np; sys.path.insert(0, "/home/user/betpro-ai/scripts/comite/directo")
from nucleo import *
D = cargar(sys.argv[1]); P = ajustar(D)
print("partidos", len(D["d"]), "por periodo", np.bincount(D["per"]), "con cuota", np.bincount(D["per"][P["A"]]))
print("K (cuota 1T / lambda prepartido)", round(P["K"], 4), "K2", round(P["K2"], 4), "coefB", np.round(P["coefB"], 3))
print("RESTO", np.round(P["RESTO"], 3).tolist())
# comparación de log-verosimilitud en A: mercado vs proxy vs combinado (periodos 1-2)
from scipy.stats import poisson
A = P["A"] & P["B"]
for nm, lam in (("mercado", P["lamA"]), ("proxy", P["lamB"]), ("liga", D["lgG1"])):
    for per in (0, 1, 2):
        s = A & (D["per"] == per); print(nm, per, round(poisson.logpmf(D["g1"][s], lam[s]).mean(), 4), end=" | ")
    print()
from sklearn.linear_model import PoissonRegressor
L = A & (D["per"] == 0); T = A & (D["per"] > 0)
X = np.column_stack([np.log(P["lamA"]), np.log(P["lamB"])])
pr = PoissonRegressor(alpha=1e-5).fit(X[L], D["g1"][L]); print("combinado coef", pr.coef_, "ll fuera", poisson.logpmf(D["g1"][T], pr.predict(X[T])).mean(), "mercado solo", poisson.logpmf(D["g1"][T], P["lamA"][T]).mean())
for nm, lam, msk in (("A", P["lamA"], P["A"]), ("B", P["lamB"], P["B"])):
    F = factor_F(D, lam, P["RESTO"], msk & (D["per"] == 0))
    print(nm, "F k=0..3 en m=10,15,20,25,30,35,40:"); print(np.round(F[:, [10, 15, 20, 25, 30, 35, 40]], 3))
