"""P02: última jornada de grupo en la que el empate clasifica a los dos. Uso: python3 -I grupos.py <dir trabajo> <base.pkl>"""
import sys,re,difflib,numpy as np,pandas as pd
g=pd.read_pickle(sys.argv[1]+'/games.pkl'); b=pd.read_pickle(sys.argv[2]); b=b[b.dep=='soccer']; b['dd']=pd.to_datetime(b.d)
C={'CL':'uefa.champions','EL':'uefa.europa','UCOL':'uefa.europa.conf','FIWC':'fifa.world','EURO':'uefa.euro','AFCN':'caf.nations','AFAC':'afc.asian.cup','COPA':'conmebol.america'}
x=g[g.competition_id.isin(C)&g['round'].astype(str).str.match(r'(?i)group [A-L0-9]+$')&g.home_club_goals.notna()]; F=[];Z=[]
for (c,s,r),t in x.groupby(['competition_id','season',x['round'].str.lower()]):
    eq=set(t.home_club_id)|set(t.away_club_id); n=len(t); ida=6 if n==6 else 12
    if len(eq)!=4 or n not in(6,12): continue
    t=t.sort_values('date'); a,z=t.iloc[:-2],t.iloc[-2:]; p=dict.fromkeys(eq,0)
    for q in a.itertuples(): p[q.home_club_id]+=3*(q.home_club_goals>q.away_club_goals)+(q.home_club_goals==q.away_club_goals); p[q.away_club_id]+=3*(q.home_club_goals<q.away_club_goals)+(q.home_club_goals==q.away_club_goals)
    for q in z.itertuples():
        h,w=q.home_club_id,q.away_club_id; o=[e for e in eq if e not in(h,w)]
        def den(ph,pw,e,riv): return sum(v>=(ph if e==h else pw) for v in ([pw if e==h else ph]+[p[k]+3 for k in o[:1]]+[p[o[1]]]))   # peor caso: gana uno de los otros
        def seg(ph,pw,e):
            me=ph if e==h else pw; rv=pw if e==h else ph
            return max((rv>=me)+(p[o[0]]+3>=me)+(p[o[1]]>=me),(rv>=me)+(p[o[0]]>=me)+(p[o[1]]+3>=me))<2 or (rv==me and max((p[o[0]]+3>=me)+(p[o[1]]>=me),(p[o[0]]>=me)+(p[o[1]]+3>=me))<1)
        ok=all(seg(p[h]+1,p[w]+1,e) for e in(h,w)); ya=seg(p[h],p[w]+3,h) and seg(p[h]+3,p[w],w); uno=not seg(p[h],p[w]+3,h) and not seg(p[h]+3,p[w],w)
        k='los dos lo necesitan' if ok and uno else 'solo a uno le hace falta' if ok and not ya else 'los dos ya clasificados' if ya else 'resto'
        F.append((k,c,q.date,q.home_club_name,q.away_club_name,int(q.home_club_goals),int(q.away_club_goals)))
F=pd.DataFrame(F,columns='k c d h a gh ga'.split()); F['x']=F.gh==F.ga; F['t']=F.gh+F.ga; print(F.groupby('k').agg(n=('x','size'),empates=('x','mean'),goles=('t','mean'),mas25=('t',lambda v:(v>2.5).mean())).round(3).to_string())
nr=lambda s:re.sub(r'[^a-z]','',str(s).lower()); P=[]
for r in F.itertuples():
    y=b[(b.liga==C[r.c])&((b.dd-r.d).dt.days.abs()<=1)&(b.ph==r.gh)&(b.pa==r.ga)]; best=max(((difflib.SequenceMatcher(None,nr(r.h),nr(q.hn)).ratio()+difflib.SequenceMatcher(None,nr(r.a),nr(q.an)).ratio(),i) for i,q in y.iterrows()),default=(0,None))
    if best[0]>1.0: q=b.loc[best[1]]; P.append((r.k,r.d,r.h,r.a,r.gh,r.ga,q.mx,q.to,q.qo,q.qu))
P=pd.DataFrame(P,columns='k d h a gh ga mx to qo qu'.split()); P['e']=np.where(P.mx.isna(),np.nan,np.where(P.gh==P.ga,P.mx-1,-1)); u=(P.gh+P.ga).values; P['m']=np.where(P.qu.isna(),np.nan,np.where(u<P.to,P.qu-1,np.where(u==P.to,0,-1.)))
for k,x in P.groupby('k'): e,m=x.e.dropna(),x.m.dropna(); print(f'{k:28} empate n {len(e)} ROI {100*e.mean():+.1f} % cuota media {x.mx.mean():.2f} sale {(x.gh==x.ga).mean():.2f} | Menos n {len(m)} ROI {100*m.mean():+.1f} % z {m.mean()/m.std()*len(m)**.5:+.2f}')
print(P[P.k=='los dos lo necesitan'].to_string())
