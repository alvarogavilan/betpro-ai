Orden: `datos_espn.py` y `datos_mlb.py` (Actions, workflow eeuu-props, release `eeuu-props`) → `tab.py` (pares Más/Menos) → `res.py` (liquidación con el acta)
→ `mlb_union.py` (cruce con StatsAPI) → `ciegas.py`, `modelo.py`, `nfl_sig.py`, `nhl_sig.py`, `mlb_sig.py`, `unlado.py`, `f5ml.py`, `kal_inc.py`. Se ejecutan en una carpeta
de trabajo con los ficheros de la release prefijados `rel_`. `kal.pkl` = `kalshi_eeuu.jsonl.gz` con horquilla de la vela previa.
