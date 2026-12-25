"""Aces por jugador (Sackmann ATP, WTA, Challenger): media del jugador x rival x torneo x superficie, solo con el pasado. Ciego 2022-26. Sin cuotas históricas.
Uso: python3 -W ignore aces.py <biblioteca_datos/tenis>"""
import pandas as pd,numpy as np
from collections import defaultdict
import sys; B=sys.argv[1]+'/sackmann_'; c=['tourney_id','tourney_name','surface','tourney_level','tourney_date','winner_name','loser_name','best_of','round','w_ace','w_svpt','l_ace','l_svpt','w_SvGms','l_SvGms','score']
M=pd.concat([pd.read_parquet(B+f+'.parquet',columns=c).assign(wta=f.startswith('wta')) for f in('atp_principal_1991_2026','atp_qual_challenger_2000_2026','wta_principal_1991_2026')]); M['f']=pd.to_datetime(M.tourney_date.astype(str).str[:10],errors='coerce'); M=M[(M.f>='2009')&(pd.to_numeric(M.w_svpt,errors='coerce')>20)].sort_values('f',kind='stable')
for k in('w_ace','w_svpt','l_ace','l_svpt'): M[k]=pd.to_numeric(M[k],errors='coerce')
M=M.dropna(subset=['w_ace','l_ace','l_svpt']); print('partidos',len(M))
S=defaultdict(lambda:[0,0]); D=defaultdict(lambda:[0,0]); T=defaultdict(lambda:[0,0]); G=defaultdict(lambda:[1,1]); R=[]
for r in M.itertuples():
    su=str(r.surface)[:4]; g=(r.wta,su); b=G[g][0]/G[g][1]; tn=(r.wta,str(r.tourney_name))
    for a,o,ac,sv in((r.winner_name,r.loser_name,r.w_ace,r.w_svpt),(r.loser_name,r.winner_name,r.l_ace,r.l_svpt)):
        s=S[a]; d=D[o]; t=T[tn]; sr=(s[0]+8)/(s[1]+8); dr=(d[0]+15)/(d[1]+15); tr=(t[0]+40)/(t[1]+40)   # ratios sobre lo esperado
        R.append((r.f,r.wta,su,r.best_of,tn[1],b,sr,dr,tr,ac,sv,s[1]))
        S[a][0]+=ac/1; S[a][1]+=sv*b*dr*tr; D[o][0]+=ac; D[o][1]+=sv*b*sr*tr; T[tn][0]+=ac; T[tn][1]+=sv*b*sr*dr; G[g][0]+=ac; G[g][1]+=sv
        for z in(S[a],D[o]): 
            if z[1]>300: z[0]*=.98; z[1]*=.98
R=pd.DataFrame(R,columns='f wta su bo tn b s d t ac sv n'.split()); R['bo']=pd.to_numeric(R.bo,errors='coerce').fillna(3); R['msv']=R.groupby(['wta','bo','su']).sv.transform('mean')
z=R[(R.f>='2022')&(R.n>15)]; naive=z.b*z.s*z.msv; full=naive*z.d*z.t
for w,q in z.assign(na=naive,fu=full).groupby('wta'):
    print('WTA' if w else 'ATP','n',len(q),'corr media del jugador %.3f · con rival y torneo %.3f'%(np.corrcoef(q.na,q.ac)[0,1],np.corrcoef(q.fu,q.ac)[0,1]))
    q=q[q.na>=3]; ra=q.fu/q.na; k=pd.cut(ra,[0,.6,.75,.9,1.1,1.3,1.6,9]); e=q.groupby(k,observed=True).agg(n=('ac','size'),media=('na','mean'),modelo=('fu','mean'),real=('ac','mean')); print(e.round(2))
t=pd.DataFrame([(k[1],k[0],v[0]/v[1],v[1]) for k,v in T.items() if v[1]>300],columns='torneo wta factor n'.split()).sort_values('factor'); print(t.head(8).round(2).to_string(index=False)); print(t.tail(10).round(2).to_string(index=False))
# probabilidad de pasar una línea: binomial negativa; dispersión ajustada en 2015-21 y calibración en 2022-26
from scipy.stats import nbinom
from scipy.optimize import minimize_scalar
R['mu']=(R.b*R.s*R.d*R.t*R.msv).clip(.05); tr=R[(R.f>='2015')&(R.f<'2022')&(R.n>15)]
for w in(False,True):
    q=tr[tr.wta==w]
    if len(q)<500: print('WTA' if w else 'ATP','sin muestra de ajuste',len(q)); q=tr
    esc=q.ac.sum()/q.mu.sum(); k=minimize_scalar(lambda x:-nbinom.logpmf(q.ac,np.exp(x),np.exp(x)/(np.exp(x)+q.mu*esc)).sum(),bounds=(-1,4),method='bounded').x; k=np.exp(k)
    c=R[(R.f>='2022')&(R.n>15)&(R.wta==w)&(R.mu>=2)]; na=(c.b*c.s*c.msv); lin=np.floor(na)+.5; p=1-nbinom.cdf(np.floor(lin),k,k/(k+c.mu*esc)); y=(c.ac>lin)
    print('WTA' if w else 'ATP','dispersión %.2f escala %.3f · línea = media del jugador. Prob. prevista de «más» → real:'%(k,esc),' '.join(f'{lo:.1f}: {p[(p>=lo)&(p<lo+.1)].mean():.2f}→{y[(p>=lo)&(p<lo+.1)].mean():.2f} (n {((p>=lo)&(p<lo+.1)).sum()})' for lo in np.arange(.1,.9,.1) if ((p>=lo)&(p<lo+.1)).sum()>150))
