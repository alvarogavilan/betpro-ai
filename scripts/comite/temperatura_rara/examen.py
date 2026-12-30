"""Examen único. Uso: examen.py <dir trara>"""
import sys,json,numpy as np,pandas as pd
T=sys.argv[1]; C=json.load(open(T+'/gfs.json')); Z=[np.load(T+f'/c{i}.npz',allow_pickle=True) for i in(1,2)]; R=np.concatenate([z['R'] for z in Z]); dia=np.concatenate([z['dia'] for z in Z]); H=Z[0]['H']; ks={k:i for i,k in enumerate(Z[0]['k'])}
def rara(D):
    D['Tf']=[C.get(i,[np.nan]*3)[0] for i in D.id]; o=[]
    for r in D.itertuples():
        t=r.t; hh=t.hour+t.minute/60; hh+=24*(hh<9.5); h=int(np.argmin(abs(H-hh))); d=(t-pd.Timedelta(hours=8)).dayofyear; m=abs(dia-d)<=12; o.append(np.nanmean(R[m,h,ks[f'{round(r.lat,2)}_{round(r.lon,2)}']]) if m.any() else np.nan)
    D['nor']=o; D['x']=D.Tf-D.nor; b=D.t.dt.hour; D['x']-=D.groupby(b).x.transform('mean'); return D
def liq(d,l,q,mas): z=(d.pts-l)*(1 if mas else -1); return pd.Series(np.where(l.isna()|q.isna(),np.nan,np.where(z>0,q-1,np.where(z<0,-1.,0))),d.index)
def tx(u): u=u.dropna(); n=len(u); return f'n {n:4d} ac {(u>0).sum()/max((u!=0).sum(),1)*100:4.1f}% ROI {u.mean()*100:+5.1f}% z {u.mean()/(u.std()/n**.5):+.2f}' if n>9 else f'n {n}'
U=rara(pd.read_pickle(T+'/uni.pkl')); P=rara(pd.read_pickle(T+'/pri.pkl')); P['pts']=P.gl+P.gv
q=lambda c:c.where(c.between(1.6,2.3),1.87); U['cA']=U['to']; U['qu_'],U['qo_']=q(U.cu),q(U.co); P['cA']=P['to']; P['qu_'],P['qo_']=P.qu,P.qo; P.loc[~P.comp,'cA']=np.nan; U['ap']=U.op
for D,n in((U,'UNIVERSITARIO'),(P,'PRIMAVERA MLB')):
    r=(D.pts-D.cA); ok=D.x.notna()&r.notna(); b=np.polyfit(D.x[ok],r[ok].clip(-12,12),1); e=r[ok].clip(-12,12)-np.polyval(b,D.x[ok]); print(f'\n##### {n}: {ok.sum()} partidos · rareza: desv. {D.x.std():.1f} °C, ≥ 7,8 en {(D.x>=7.8).sum()}, ≤ −7,8 en {(D.x<=-7.8).sum()} · carreras − línea por °C: {b[0]:+.3f} (z {b[0]/(e.std()/D.x[ok].std()/ok.sum()**.5):+.2f})')
    if n[0]=='U': o2=ok&D.ap.notna(); print('  la línea se mueve con la rareza: corr',round((D.cl-D.ap)[o2].corr(D.x[o2]),3))
    L=[('línea final',D.cA)]+([('APERTURA (principal)',D.ap)] if n[0]=='U' else [])
    for mas in(True,False):
        for ln,l in L:
            qq=(D.qo_ if mas else D.qu_) if ln=='línea final' else pd.Series(1.87,D.index); u=liq(D,l,qq,mas); s=lambda c:(D.x>=c) if mas else (D.x<=-c); k=s(7.8)&D.x.notna()
            print(f'{"Más con calor raro" if mas else "Menos con frío raro":20s} {ln:22s} {tx(u[k])} | a todos {tx(u[D.x.notna()])} | media peor {tx(liq(D[k],l[k]+(.5 if mas else -.5),qq[k],mas))}'); print('      ',{int(y):tx(g) for y,g in u[k].groupby(D.y[k])}); print('       cortes',{c:tx(u[s(c)]) for c in(5,6,9,10)})
U.to_pickle(T+'/uni_x.pkl')
