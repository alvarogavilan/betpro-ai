# ¿Se puede anticipar el cierre de Pinnacle con información de apertura? regresión lineal de logit(p cierre)-logit(p apertura)
import numpy as np, pandas as pd
X = pd.read_pickle("datos.pkl")
def fair(c):
    inv = 1 / X[c].values; return inv / inv.sum(1, keepdims=True)
lg = lambda p: np.log(p / (1 - p))
for nm, o, c, others in (("1X2", ["PSH","PSD","PSA"], ["PSCH","PSCD","PSCA"], {"avg":["AVGH","AVGD","AVGA"],"b365":["BH","BD","BA"],"wh":["WH","WD","WA"],"max":["MAXH","MAXD","MAXA"]}),
                         ("OU", ["PO","PU"], ["PCO","PCU"], {"avg":["AVGO","AVGU"],"b365":["BO","BU"]}),
                         ("AH", ["PAHH","PAHA"], ["PCAHH","PCAHA"], {"avg":["AVGAHH","AVGAHA"],"b365":["BAHH","BAHA"]})):
    Fo, Fc = fair(o), fair(c)
    for i in range(len(o)):
        y = lg(Fc[:, i]) - lg(Fo[:, i])
        feats = {k: lg(fair(v)[:, i]) - lg(Fo[:, i]) for k, v in others.items()}
        ok = np.isfinite(y) & np.all([np.isfinite(v) for v in feats.values()], axis=0)
        if nm == "AH": ok &= (X.AHh.values == X.AHCh.values)
        tr = ok & (X.temp.values <= 2223); te = ok & (X.temp.values >= 2324)
        M = np.column_stack([np.ones(ok.sum())] + [feats[k][ok] for k in feats])
        Mtr = np.column_stack([np.ones(tr.sum())] + [feats[k][tr] for k in feats]); Mte = np.column_stack([np.ones(te.sum())] + [feats[k][te] for k in feats])
        b, *_ = np.linalg.lstsq(Mtr, y[tr], rcond=None)
        pred = Mte @ b; r2 = 1 - np.var(y[te] - pred) / np.var(y[te])
        print(nm, o[i], "n", tr.sum(), te.sum(), "coef", dict(zip(["c"] + list(feats), b.round(3))), "R2 fuera", round(r2, 3), "sd mov", round(np.std(y[te]), 3))
