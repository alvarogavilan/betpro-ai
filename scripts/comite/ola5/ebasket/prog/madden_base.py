import sys; sys.path.insert(0,'/home/user/ag_datos/ola5/ebasket/prog')
from carga import *; from motor import *; import contextlib,io
def base():
    with contextlib.redirect_stdout(io.StringIO()): L,_=carga('KXEFOOTBALLGAME')
    H={h['ev']:h for h in lee(D+'kal/hitos_KXEFOOTBALLGAME.jsonl.gz')}; pl=lambda s:(re.search(r'\(([^()]*)\)$',s or '') or [0,None])[1]; O=[]
    for r in L:
        d=H[r['ev']]['det'] or {}; h,a=pl(d.get('home_team_name')),pl(d.get('away_team_name'))
        if h==r['b'] and a==r['a'] and h!=a:   # se pone siempre a = local del marcador
            for x,y in(('a','b'),('ea','eb'),('ta','tb'),('va','vb')): r[x],r[y]=r[y],r[x]
            r['ga']=1-r['ga']
        elif not(h==r['a'] and a==r['b']): continue
        r['hora']=r['ini'] if r['t']>=c(12,1) else None; O.append(r)   # hora real de inicio: solo fiable desde el 1/12
    return O
