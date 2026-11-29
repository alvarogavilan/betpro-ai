import sys, numpy as np, pandas as pd
A = pd.read_pickle("apuestas.pkl"); pd.set_option("display.width", 250); pd.set_option("display.max_columns", 30)
A = A[A.cuota <= 10]
A["eb"] = pd.cut(A.edge, [-1, -0.02, 0, 0.01, 0.02, 0.03, 0.05, 0.08, 1])
t = A.groupby(["mercado", "momento", "eb"], observed=True).profit.agg(["size", "mean"]).round(3)
print(t.unstack("eb").to_string())
for m in ["1X2", "OU25", "AH"]:
    for mo in ["ape", "cie", "ape_vsC"]:
        s = A[(A.mercado == m) & (A.momento == mo) & (A.edge >= 0.02)]
        print(m, mo, "edge>=2%", s.groupby("temp").profit.agg(["size", "mean"]).round(3).T.to_string())
