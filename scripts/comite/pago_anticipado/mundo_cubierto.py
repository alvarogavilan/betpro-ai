"""Examen de PROTOCOLO_mundo_cubierto.md. Uso: mundo_cubierto.py <mundo.pkl de ligas_mundo.py> <carpeta XXX.csv> <carpeta espn>"""
import sys,os,json,gzip,numpy as np,pandas as pd
AQ=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,AQ); import futbol as f
s=open(AQ+'/ligas_mundo_oferta.py').read(); exec(s[s.index('L=dict('):s.index('V=[]')].replace("k=M.set","k=M.set"))
R=pd.read_pickle(sys.argv[1]); k=M.set_index(['Div','Date','HomeTeam','AwayTeam'])[['uH','uA']]; k=k[~k.index.duplicated()]; j=k.reindex(pd.MultiIndex.from_arrays([R.pais,R.fecha,R.Home,R.Away])); R['u']=np.where(R.lado=='H',j.uH.values,j.uA.values)
E3=R[['BFECH','BFECD','BFECA']].astype(float); R['ex']=((1/E3).sum(axis=1)-1).clip(lower=0); R['b']=np.where(R.lado=='H',E3.BFECH,E3.BFECA); mes=(R.fecha.max()-R.fecha.min()).days/30.4
tick=lambda l: np.select([l<2,l<3,l<4,l<6,l<10],[.01,.02,.05,.1,.2],.5)
def exa(c,kk,mostrar=''):
    b=R.b.values; l=np.maximum(1/np.maximum(1/b-kk*R.ex/3,1e-3),b+(tick(b) if kk==2 else 0)); q=R.O/(l-c); ql=-1+q*(1-c); ev=ql+R.pm*R.O; m=(l>1.01)&(R.O<12)&(ev>=.01)&(ql<=.01); W=R.assign(ql=ql,ev=ev,cap=1+q*(l-1))[m]; tot=len(W); W=W[W.u.notna()].copy(); W['y']=W.u.astype(bool)&~W.gana; W['pn']=np.where(W.y,W.ql+W.O,W.ql); n=len(W); z=W.pn.mean()/W.pn.std()*n**.5; g=W.groupby(W.fecha.dt.to_period('M')).pn.sum()
    print(f"{mostrar:38s} n {tot} ({tot/mes:.0f}/mes), con goles {n} · EV {100*W.ev.mean():+.2f}% · real {100*W.pn.mean():+.2f}% z {z:+.2f} · salta {100*W.y.mean():.2f}% ({W.y.sum()}) previsto {100*W.pm.mean():.2f}% ({W.pm.sum():.1f}) · cuota {W.O.mean():.2f} · meses verdes {100*(g>0).mean():.0f}% · €/mes a 100: EV {100*W.ev.mean()*tot/mes:+.0f} real {100*W.pn.mean()*tot/mes:+.0f} · retenido {100*W.cap.mean():.0f} €"); return W,z
print(f'{len(R)//2} partidos, {mes:.0f} meses, con goles {R.u.notna().mean():.0%}'); W,z=exa(.05,2,'PRINCIPAL 5 %, precio en contra'); n=len(W)
print('  →','SIN POTENCIA' if n<100 else 'APRUEBA' if z>1.65 and W.y.sum()>=.75*W.pm.sum() else 'NO APRUEBA'); print('  por país:',W.groupby('pais').agg(n=('pn','size'),real=('pn','mean')).mul([1,100]).round(1).T.to_string()); W.to_pickle(os.path.dirname(sys.argv[1])+'/mundo_cub.pkl')
exa(.05,1,'5 %, a mitad de horquilla'); exa(.02,2,'2 %, precio en contra'); exa(.02,1,'2 %, a mitad de horquilla')
