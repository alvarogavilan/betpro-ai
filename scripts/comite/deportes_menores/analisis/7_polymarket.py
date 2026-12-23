import json,gzip,collections,math,re,sys
import numpy as np,pandas as pd
from math import erfc,sqrt
S={x[0]:x for x in json.load(gzip.open('poly_sel.json.gz','rt'))}
P={}
n=0
for l in open('ops_sel.tsv'):
    t,m,o,s,p,q=l.rstrip().split('\t'); t=int(t);m=int(m) if not isinstance(next(iter(S)),str) else m;o=int(o);p=float(p); x=S[m]
    ini=x[10]
    if not ini: continue
    n+=1; cut=60 if x[6] and str(x[6]).startswith('cricket') and x[6]!='cricket_match_to_go_till' else 1
    d=(ini-t)/60
    if not cut<=d<=360: continue
    lado,c=(o,p) if s=='B' else (1-o,1-p)
    if not .01<=c<=.99: continue
    a=P.setdefault((m,lado),(-1,0,0)); 
    if t>a[0]: P[(m,lado)]=(t,c,p*float(q))
WOM=re.compile(r'women|wbbl|wncl|wpl|cricwcl|\bw\b',re.I); T10=re.compile('t10|odc|ecs|tens',re.I)
def dep(x):
    s=x[3]; 
    if x[6] and x[6].startswith('cricket'): return x[6]
    if x[6] in('first_innings_totals','second_innings_totals','cricket_match_to_go_till'): return x[6]
    if s in('mlp','major-league-pickleball'): return 'pickleball'
    if s.startswith('hb'): return 'balonmano'
    if s.startswith('vb'): return 'voley'
    if s in('nrl-games','super-league-games'): return 'rugby league'
    if s in('afl-games','aflw-games'): return 'AFL'
    if 'rugby' in s or s.startswith('ru') or s=='six-nations': return 'rugby union'
    return 'criquet'
R=[]
for (m,l),(t,c,u) in P.items():
    x=S[m]; w=x[9][l]
    if w not in(0,1,0.0,1.0): continue
    cost=min(.999,c+.01+.05*c*(1-c))
    R.append(dict(ev=x[2],m=m,l=l,ini=x[10],c=c,cost=cost,u=u,w=w,ret=w/cost-1,g=dep(x),mt=x[6],lab=x[8][l],q=x[5],s=x[3],t=x[4],v=x[12]))
d=pd.DataFrame(R).sort_values('ini'); d['par']=d.t.str.replace(' - .*','',regex=True)+d.ini.astype(int).astype(str); d['fem']=d.t.str.contains('Women|WPL|WBBL',regex=True)|d.s.str.contains('women|wbbl|wncl|odcw|wcl|cl2w')
d['t10']=d.s.str.contains('t10|odc|hksixes')
fe={}
for g,x in d.groupby('g'):
    e=x.drop_duplicates('par').par.tolist()
    for i,z in enumerate(e): fe[(g,z)]='T' if i<len(e)/2 else 'E' if i<len(e)*.75 else 'C'
d['f']=[fe[(a,b)] for a,b in zip(d.g,d.par)]; d.to_pickle('poly.pkl')
print(d.groupby('g').agg(par=('par','nunique'),n=('m','size'),mk=('m','nunique'),c=('c','mean'),w=('w','mean'),usd=('u','median')))
def est(x):
    k=x.par.nunique()
    if k<3: return (k,len(x),np.nan,np.nan)
    s=x.groupby('par').ret.agg(['sum','size']); m=s['sum'].sum()/s['size'].sum(); r=s['sum']-m*s['size']; se=math.sqrt((r**2).sum())/s['size'].sum(); return (k,len(x),m,m/se if se else np.nan)
V=[]
def add(n,x):
    if x.par.nunique()>=20: V.append([n]+[z for f in 'TEC' for z in est(x[x.f==f])]+[x.cost.mean()])
B=[0,.05,.1,.2,.35,.5,.65,.8,.9,.95,1]
for g,x in d.groupby('g'):
    subs=[('',x)]
    if g in('criquet','cricket_toss_winner','cricket_toss_match_double','cricket_most_sixes','cricket_team_top_batter','cricket_completed_match'): subs+=[(' femenino',x[x.fem]),(' T10/ODC',x[x.t10])]
    if g=='rugby union': subs+=[(' '+s,x[x.s==s]) for s in x.s.value_counts().index[:5]]
    for tag,y in subs:
        yn=y.lab.isin(['Yes','No'])
        add(f'{g}{tag} Sí',y[y.lab=='Yes']); add(f'{g}{tag} No',y[y.lab=='No'])
        add(f'{g}{tag} equipo 1',y[~yn&(y.l==0)]); add(f'{g}{tag} equipo 2',y[~yn&(y.l==1)])
        em=y.q.str.contains('draw|Draw|tie|Tie',regex=True); add(f'{g}{tag} empate Sí',y[em&(y.lab=='Yes')]); add(f'{g}{tag} empate No',y[em&(y.lab=='No')])
        for a,b in zip(B,B[1:]):
            z=y[(y.c>=a)&(y.c<b)]
            if tag=='' or a in(.05,.2,.5,.8): add(f'{g}{tag} precio [{a},{b})',z)
T=pd.DataFrame(V,columns=['regla']+[a+f for f in 'TEC' for a in('p','n','roi','z')]+['cost']); T['cand']=(T.roiT>0)&(T.roiE>0)&(T.zT>1)&(T.zE>1)&(T.pT>=15)&(T.pE>=15); T.to_pickle('T_poly.pkl')
pd.set_option('display.width',250); pd.set_option('display.max_colwidth',60); pd.set_option('display.max_rows',300)
print('variantes',len(T),'cand',T.cand.sum()); print(T[(T.roiT>0)&(T.roiE>0)][['regla','pT','roiT','zT','pE','roiE','zE','cost','cand']].round(3).to_string(index=False))
