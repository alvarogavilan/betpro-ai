# Uso: caja.py <dir lib> <dir quin> <salida.pkl>   -> una fila por partido: tiros, faltas, público, sede, oficiales, profundidad de banquillo
import sys,gzip,json,glob,pandas as pd,numpy as np
lib,quin,sal=sys.argv[1:4]; F=[]
def par(b,k):
    for kk,v in b.items():
        if kk.startswith(k+'Made-') :
            try: a,c=v.split('-'); return float(a),float(c)
            except Exception: return np.nan,np.nan
    return np.nan,np.nan
def nu(b,*ks):
    for k in ks:
        try: return float(b[k])
        except Exception: pass
    return np.nan
for f in sorted(glob.glob(lib+'/nbaest__espn_ncaab_*.gz')):
    for l in gzip.open(f,'rt'):
        if len(l)<5: continue
        d=json.loads(l); r=dict(id=int(d['id']),publico=d.get('publico'),sede_nom=(d.get('sede') or {}).get('nom'),ciudad=(d.get('sede') or {}).get('ciudad'),ofic='|'.join(o['n'] for o in (d.get('ofic') or []) if o.get('n')))
        for s,k in (('h','home'),('a','away')):
            b=(d.get('box') or {}).get(k) or {}
            r[s+'_fgm'],r[s+'_fga']=par(b,'fieldGoals'); r[s+'_3m'],r[s+'_3a']=par(b,'threePointFieldGoals'); r[s+'_ftm'],r[s+'_fta']=par(b,'freeThrows')
            r[s+'_or']=nu(b,'offensiveRebounds'); r[s+'_to']=nu(b,'totalTurnovers','turnovers'); r[s+'_pf']=nu(b,'fouls')
        F.append(r)
B=pd.DataFrame(F).drop_duplicates('id').set_index('id'); Q=[]
for f in sorted(glob.glob(quin+'/quinteto__ncaab_*.gz')):
    for l in gzip.open(f,'rt'):
        if len(l)<5: continue
        d=json.loads(l); r=dict(id=int(d['id']))
        for s,k in (('h','home'),('a','away')):
            m=[]
            for j in ((d.get('eq') or {}).get(k) or {}).get('j',[]):
                try: m.append(float(j[2]))
                except Exception: pass
            m=sorted([x for x in m if x>0],reverse=True); t=sum(m)
            r[s+'_top6']=sum(m[:6])/t if t>150 else np.nan   # peso de los 6 que más juegan
        Q.append(r)
Q=pd.DataFrame(Q).drop_duplicates('id').set_index('id'); B=B.join(Q); B.to_pickle(sal); print(B.shape)
