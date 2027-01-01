import json,numpy as np,pandas as pd
src=open('/home/user/betpro-ai/scripts/comite/suelo_cero/estudio.py').read().split("lo,hi=")[0]; import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(src)
u['dd']=u.d.astype(str); u['dv']=pd.to_numeric(u.get('dv',np.nan),errors='coerce') if 'dv' in u else np.nan
R=(('≥13 → Menos',lambda d:d.ap>=13,False),('≥15 → Menos',lambda d:d.ap>=15,False),('≤10,5 → Más',lambda d:d.ap<=10.5,True))
for n,f,m in R:
    d=u[f(u)]; c=d[d.y==2026]; print(n,'| 2024',r(g(d[d.y==2024],m),d.dd),'| 2025',r(g(d[d.y==2025],m),d.dd),'| CIEGO 2026',r(g(c,m),c.dd),'| total',r(g(d,m),d.dd))
