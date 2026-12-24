"""Intento de tumbar sistema_bono.py y dinero por saldo (24/12/2026). Configuración congelada: N 14, EV ≥ 0, cuota ≤ 2. Uso: python3 -W ignore sistema_dudas.py <pp.pkl> <sincub.pkl> <bono 1|0> <semilla> <saldo> [mundo.pkl]
 Con mundo.pkl: Europa desde ago-2025 + las 15 ligas de fuera, solo «esperado» (en esas ligas no se liquida la oferta)."""
import sys,os; AQ=os.path.dirname(os.path.abspath(__file__)); import importlib.util
SEM,KK=int(sys.argv[4]),float(sys.argv[5]); MU=sys.argv[6] if len(sys.argv)>6 else None
sp=importlib.util.spec_from_file_location('sb',AQ+'/sistema_bono.py'); m=importlib.util.module_from_spec(sp); sp.loader.exec_module(m); import numpy as np,pandas as pd
m.K=KK; m.NS=1200; A=m.A; A=A[A.per=='EXAMEN']
def par(A,cfg): return pd.DataFrame([r for i,g in enumerate([g for _,g in A.sort_values(['fecha','ev'],ascending=[True,False]).groupby('fecha')]) if (r:=m.dia((g,cfg,i+SEM*10**5)))],columns=['fecha','per','e','v','r','S','D','T','C','n'])
def fila(t,d,nm,real=True):
    e,v=d.e.sum()/nm,np.sqrt(d.v.sum()/nm); print(f"  bono {m.SB:.0f} semilla {SEM} saldo {KK:.0f} · {t:34} esperado {e:+5.0f} €/mes ± {v:4.0f} (ratio {e/v:.3f})"+(f" · dio {d.r.sum()/nm:+5.0f}" if real else '')+f" · apostado/mes sencillas {d.S.sum()/nm:.0f}, dobles {d.D.sum()/nm:.0f}, triples {d['T'].sum()/nm:.0f}, cuádruples {d.C.sum()/nm:.0f}")
if MU:
    W=pd.read_pickle(MU); W=W[(W.O>=1.1)&(W.O<=12)&np.isfinite(W.ev)].reset_index(drop=True); W=W.assign(per='EXAMEN',pc=W.p,evc=W.ev,cobra=W.gana.astype(int),partido=W.pais+W.Date+W.Home,pn=W.pn0)[['fecha','per','O','p','pc','pm','ev','evc','gana','cobra','partido','pn']].drop_duplicates('partido'); W.index=-1-W.index
    A=A[A.fecha>=W.fecha.min()]; A=A[W.columns]; nm=(W.fecha.max()-W.fecha.min()).days/30.4; Y=pd.concat([A,W])
    for t,c in(('Europa + 15, solo sencillas',(0,0,0)),('Europa + 15, sencillas + sistema',(14,0,2))): fila(t,par(Y,c),nm,False)
else:
    nm=(A.fecha.max()-A.fecha.min()).days/30.4
    for t,c in(('solo sencillas',(0,0,0)),('sencillas + sistema',(14,0,2))): fila(t,par(A,c),nm)
