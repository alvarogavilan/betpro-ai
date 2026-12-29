"""Tabla de partidos de fútbol con una casa previa por partido (total y hándicap con las dos cuotas, cierre y apertura). Uso como módulo: carga(dir)."""
import os,sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from sedes_clave import *
import gzip,json,glob,re,numpy as np,pandas as pd
def dec(a):
    try: a=float(str(a).replace('EVEN','100').replace('+','')); return 1+(a/100 if a>=100 else 100/-a) if abs(a)>=100 else np.nan
    except Exception: return np.nan
def num(x):
    try: return float(str(x).lower().lstrip('ou').replace('+',''))
    except Exception: return np.nan
PREF=('Bet365','Bet 365','DraftKings','ESPN BET','DraftKings (old)','Unibet')
ok=lambda a,b:1.0<=1/a+1/b<=1.12 if a==a and b==b else False
def carga(D):
    R={}
    for f in sorted(glob.glob(D+'/verano__fut_*.gz')):
        for l in gzip.open(f,'rt'):
            p=json.loads(l)
            if p['est'] not in('STATUS_FULL_TIME','STATUS_FINAL_AET','STATUS_FINAL_PEN') : continue
            e=p['eq']; a=(p['sede'] or {}).get('address') or {}
            r=dict(id=p['id'],l=p['l'],t=p['t'],est=p['est'],h=e['home']['id'],a=e['away']['id'],hn=e['home']['nom'],an=e['away']['nom'],gh=num(e['home']['g']),ga=num(e['away']['g']),neu=bool(p['neu']),ci=a.get('city'),pa=a.get('country'),k=clave(p)[0],xy=clave(p)[1],techo=techo(p),campo=(p['sede'] or {}).get('fullName'),arb=(p.get('arb') or [None])[0])
            od=sorted(p['od'],key=lambda o:PREF.index(o['c']) if o['c'] in PREF else 9)
            for o in od:
                qo,qu,to=dec(o['qo']),dec(o['qu']),num(o['to'])
                if 'to' not in r and .5<=to<=6.5 and ok(qo,qu) and .3<=qu/(qo+qu)<=.7: r.update(c=o['c'],to=to,qo=qo,qu=qu)
                op=o['open']; a1,a2,a3=num(op['to']),dec(op['qo']),dec(op['qu'])
                if 'ato' not in r and .5<=a1<=6.5 and ok(a2,a3) and .3<=a3/(a2+a3)<=.7: r.update(ato=a1,aqo=a2,aqu=a3)
                sp,qh,qa=num(o['sp']),dec(o['qh']),dec(o['qa'])
                if 'sp' not in r and abs(sp)<=4 and ok(qh,qa) and .25<=qa/(qh+qa)<=.75: r.update(sp=sp,qh=qh,qa=qa)
                m=[dec(o[k]) for k in('mh','md','ma')]
                if 'mh' not in r and all(x==x for x in m) and 1<sum(1/x for x in m)<1.2: r.update(mh=m[0],md=m[1],ma=m[2])
            R[p['id']]=r
    d=pd.DataFrame(R.values()); d['t']=pd.to_datetime(d.t,utc=True); d['g']=d.gh+d.ga
    d.loc[d.est!='STATUS_FULL_TIME',['to','ato','sp','mh']]=np.nan   # con prórroga el marcador no es el de 90 minutos
    return d.sort_values('t').reset_index(drop=True)
def liq(x,q):
    """x = resultado a favor − línea (admite cuartos); q cuota"""
    x=np.asarray(x,float); q=np.asarray(q,float); u=lambda z:np.where(z>1e-9,q-1,np.where(z<-1e-9,-1.,0.)); c=np.isclose(np.abs(x*4%2),1); return np.where(np.isnan(x)|np.isnan(q),np.nan,np.where(c,(u(x+.25)+u(x-.25))/2,u(x)))
if __name__=='__main__':
    import sys; d=carga(sys.argv[1]); print(len(d),d.est.value_counts().to_dict(),'con total',d.to.notna().sum(),'apertura',d.ato.notna().sum(),'hándicap',d.sp.notna().sum()); print(d.to.value_counts().head(12).to_dict()); d['y']=d.t.dt.year
    # ¿hay fuga? (cuotas tomadas con el partido en marcha): si la línea «sabe» el resultado, la calibración por tramos sale demasiado buena
    p=(1/d.qo)/(1/d.qo+1/d.qu); s=d.to.notna()&(d.to%1==.5); y=(d.g>d.to).astype(float)
    # solo control de calibración, sin separar por tiempo ni sede
    b=pd.cut(p[s],[0,.1,.2,.3,.35,.4,.45,.5,.55,.6,.65,.7,.8,.9,1]); print(pd.DataFrame(dict(p=p[s],y=y[s])).groupby(b).agg(n=('p','size'),p=('p','mean'),y=('y','mean')).round(3).to_string())
    print(d[s].groupby(['y','c']).size().unstack(fill_value=0).to_string()); print((1/d.qo+1/d.qu).groupby(d.y).mean().round(3).to_dict())
    print('signo del hándicap: corr con margen',d.sp.corr(d.gh-d.ga).round(3),'corr sp-prob local',d.sp.corr(1/d.mh).round(3))
