import sys,json,gzip,collections; import sig; from sig import *
if 'ciego' in sys.argv: sig.FASES.append('C')
l='mlb'; d=pd.read_pickle(f'mod_{l}.pkl'); X,idm,manos=pickle.load(open(f'mlbctx_{l}.pkl','rb')); R=pickle.load(open(f'res_{l}.pkl','rb')); d=d[d.e.isin(X)].copy()
# --- contexto causal desde StatsAPI 2023-26
gs=[]
for a in range(2023,2027):
    for x in gzip.open(f'rel_mlb_{a}.jsonl.gz','rt'): gs.append(json.loads(x))
gs.sort(key=lambda g:g['t'])
class Acu:
    def __init__(s): s.d=collections.defaultdict(lambda:[0.,0.])
    def r(s,k,m,n0): a=s.d.get(k,(0,0)); return (a[0]+m*n0)/(a[1]+n0)
    def m(s,k,x,n,dec=1.): v=s.d[k]; v[0]=v[0]*dec+x; v[1]=v[1]*dec+n
uK,parkHR,pK,pHR,bK,bHR,parkR=Acu(),Acu(),Acu(),Acu(),Acu(),Acu(),Acu(); KP=.222; HRP=.031; C={}; ordu=collections.defaultdict(list); ult={}
for g in gs:
    pk=g['pk']; T=g.get('tiempo') or {}; 
    try: tf=float(T.get('temp'))
    except Exception: tf=np.nan
    w=T.get('wind') or ''; 
    try: mph=float(w.split(' ')[0])
    except Exception: mph=0.
    dr=1 if 'Out To' in w else -1 if 'In From' in w else 0; techo=T.get('condition') in('Dome','Roof Closed')
    c={'tf':tf,'vien':0 if techo else mph*dr,'techo':techo,'arbK':uK.r(g['arb'],0,1500),'pHR':parkHR.r(g['sede'],1,3000),'pR':parkR.r(g['sede'],1,60),'dn':g['dn'],'dh':g['dh'],'sede':g['sede'],'l':{}}
    for s,o in(('home','away'),('away','home')):
        tit=[b for b in g[s]['bat'] if int(b[2])%100==0]; ab=next((p for p in g[o]['pit'] if p[11]),None)
        c['l'][s]={'lk':np.mean([bK.r(b[0],KP,120) for b in tit]) if tit else np.nan,'sp':ab and ab[0],'spK':pK.r(ab[0],KP,150) if ab else np.nan,'spHR':pHR.r(ab[0],HRP,400) if ab else np.nan}
        for b in tit:
            v=ordu[b[0]]; o_=int(b[2])//100; c[('b',b[0])]=(o_,np.mean(v[-10:]) if len(v)>=5 else np.nan,bHR.r(b[0],HRP,250)); v.append(o_)
        q=ab and ult.get(ab[0]); dia=pd.Timestamp(g['d']).toordinal()
        if ab: c[('p',ab[0])]=(dia-q[0] if q else np.nan,q[1] if q else np.nan,np.mean([x for x in q[2][-5:]]) if q else np.nan); ult[ab[0]]=(dia,ab[10],(q[2] if q else [])+[ab[9]])
    C[pk]=c
    k=n=hr=0; esp=0
    for s,o in(('home','away'),('away','home')):
        for b in g[s]['bat']:
            pa,hh,so=b[4],b[9],b[13]; k+=so;n+=pa;hr+=hh; esp+=pa*bK.r(b[0],KP,120); bK.m(b[0],so,pa,.999); bHR.m(b[0],hh,pa,.9995)
        for p in g[s]['pit']: pK.m(p[0],p[7],p[9],.98); pHR.m(p[0],p[8],p[9],.99)
    if n: uK.m(g['arb'],k-esp,n); parkHR.m(g['sede'],hr/HRP,n); parkR.m(g['sede'],((g['home']['r'] or 0)+(g['away']['r'] or 0))/8.9,1)
d['pk']=[X[e]['pk'] for e in d.e]; ctx=[C[p] for p in d.pk]
for k in('tf','vien','techo','arbK','pHR','pR','dn','sede'): d[k]=[c[k] for c in ctx]
lado=['home' if h==q else 'away' for h,q in zip(d.h,d.equipo)]; otro={'home':'away','away':'home'}
sid=[idm.get(q) for q in d.quien]
PIT=['Total Strikeouts','Total Outs Recorded','Total Hits Allowed','Earned Runs Allowed','Total Walks Allowed']; pit=d.tipo.isin(PIT).values
d['lkr']=[c['l'][otro[s]]['lk'] if p else np.nan for c,s,p in zip(ctx,lado,pit)]          # K% de la alineación rival (lanzador)
d['spK']=[c['l'][s]['spK'] for c,s in zip(ctx,lado)]; d['spHR']=[c['l'][s]['spHR'] for c,s in zip(ctx,lado)]   # abridor rival (bateador)
spm=[c['l'][s]['sp'] for c,s in zip(ctx,lado)]
def plat(b,p):
    x,y=manos.get(b),manos.get(p)
    if not x or not y: return 0
    return 1 if x[1]=='S' or x[1]!=y[2] else -1
d['plat']=[plat(b,p) if not q else 0 for b,p,q in zip(sid,spm,pit)]
bb=[c.get(('b',i),(np.nan,)*3) for c,i in zip(ctx,sid)]; d['ord'],d['dord'],d['bHR']=[x[0] for x in bb],[x[0]-x[1] for x in bb],[x[2] for x in bb]
pp=[c.get(('p',i),(np.nan,)*3) for c,i in zip(ctx,sid)]; d['desc'],d['pcult'],d['bfm']=[x[0] for x in pp],[x[1] for x in pp],[x[2] for x in pp]
o=pd.concat([pd.DataFrame()]); od={}
import glob
for fn in glob.glob('rel_espn_mlb_*.jsonl.gz'):
    for x in gzip.open(fn,'rt'):
        r=json.loads(x)
        for q in r['odds']:
            if q[0] in('58','100'): od[r['e']]=(q[2].get('overUnder'),q[2].get('homeTeamOdds',{}).get('moneyLine'))
d['tot']=[od.get(e,(np.nan,0))[0] for e in d.e]; d['tot']=pd.to_numeric(d.tot)
HRB=['Total Home Runs Hit','Total Bases','Total Hits','Total Hits + Runs + RBIs','Total RBIs','Total Runs Scored','Total Singles Hit','Total Doubles Hit','Total Walks (Batter)','Total Stolen Bases']
G={t:[t] for t in PIT+HRB+['Team Total Runs','1st 5 Innings Total Runs']}; G.update(poder=['Total Home Runs Hit','Total Bases','Total Doubles Hit'],bateo=HRB[1:6],eq=['Team Total Runs','1st 5 Innings Total Runs'])
d['jr']=d.groupby('tipo').po.rank(pct=True); qd=d[d.fase!='C']
Q=lambda c,p,m:d.loc[m&(d.fase!='C'),c].quantile(p)
mv=np.where(d.lv==d.lo,(1/d.vo)/(1/d.vo+1/d.vu)-d.po,np.sign(d.lv-d.lo)*.06); d['mv']=mv
# incoherencia: suma de totales de equipo frente al total; F5 frente al total
lin=lambda q:q.lo+(q.po-.5)*4
tt=d[d.tipo=='Team Total Runs'].drop_duplicates(['e','quien']); s=lin(tt).groupby(tt.e).agg(['sum','size']); s=s[s['size']==2]['sum']; d['sumeq']=d.e.map(s)-d.tot
f5=d[d.tipo.str.startswith('1st 5')].drop_duplicates('e').set_index('e'); d['f5r']=(d.e.map(f5.lo+(f5.po-.5)*3))/d.tot
FA=[('a ciegas',lambda d,m:m),('calor>=85',lambda d,m:m&(d.tf>=85)&~d.techo),('frio<=55',lambda d,m:m&(d.tf<=55)&~d.techo),('viento fuera>=10',lambda d,m:m&(d.vien>=10)),('viento dentro>=10',lambda d,m:m&(d.vien<=-10)),
 ('calor>=80 y viento fuera>=8',lambda d,m:m&(d.tf>=80)&(d.vien>=8)),('frio<=62 y viento dentro>=8',lambda d,m:m&(d.tf<=62)&(d.vien<=-8)),('techo',lambda d,m:m&d.techo),
 ('arbitro K alto',lambda d,m:m&(d.arbK>=Q('arbK',.85,m))),('arbitro K bajo',lambda d,m:m&(d.arbK<=Q('arbK',.15,m))),('parque HR alto',lambda d,m:m&(d.pHR>=1.12)),('parque HR bajo',lambda d,m:m&(d.pHR<=.88)),
 ('Coors',lambda d,m:m&(d.sede=='Coors Field')),('dia',lambda d,m:m&(d.dn=='day')),('total>=9.5',lambda d,m:m&(d.tot>=9.5)),('total<=7.5',lambda d,m:m&(d.tot<=7.5)),
 ('favorito prop (prob top10%)',lambda d,m:m&(d.jr>=.9)),('prob baja 10%',lambda d,m:m&(d.jr<=.1)),
 ('racha5>=80%',lambda d,m:m&(d.n>=5)&(d.h5>=.8)),('racha5<=0%',lambda d,m:m&(d.n>=5)&(d.h5<=0)),('racha10 alta',lambda d,m:m&(d.n>=10)&(d.h10-d.h40>=.25)),('racha10 baja',lambda d,m:m&(d.n>=10)&(d.h10-d.h40<=-.25)),
 ('historial >> precio',lambda d,m:m&(d.n>=25)&(d.h40-d.po>=.12)),('historial << precio',lambda d,m:m&(d.n>=25)&(d.h40-d.po<=-.12)),('poco historial',lambda d,m:m&(d.n<=5)),
 ('rival concede',lambda d,m:m&(d.conc>=Q('conc',.85,m))),('rival no concede',lambda d,m:m&(d.conc<=Q('conc',.15,m)))]
FP=[('alineacion rival K alto',lambda d,m:m&(d.lkr>=Q('lkr',.85,m))),('alineacion rival K bajo',lambda d,m:m&(d.lkr<=Q('lkr',.15,m))),('arbK+lkr altos',lambda d,m:m&(d.lkr>=Q('lkr',.7,m))&(d.arbK>=Q('arbK',.7,m))),('arbK+lkr bajos',lambda d,m:m&(d.lkr<=Q('lkr',.3,m))&(d.arbK<=Q('arbK',.3,m))),
 ('>=100 lanz. ult',lambda d,m:m&(d.pcult>=100)),('<=70 lanz. ult',lambda d,m:m&(d.pcult<=70)),('descanso 4',lambda d,m:m&(d.desc<=5)),('vuelta >=15 dias',lambda d,m:m&(d.desc>=15)),('debut/sin salida previa',lambda d,m:m&d.desc.isna())]
FB=[('ventaja mano',lambda d,m:m&(d.plat==1)),('desventaja mano',lambda d,m:m&(d.plat==-1)),('sube en el orden>=2',lambda d,m:m&(d.dord<=-2)),('baja en el orden>=2',lambda d,m:m&(d.dord>=2)),('orden 1-2',lambda d,m:m&(d.ord<=2)),('orden 8-9',lambda d,m:m&(d.ord>=8)),
 ('abridor HR alto',lambda d,m:m&(d.spHR>=Q('spHR',.85,m))),('abridor HR bajo',lambda d,m:m&(d.spHR<=Q('spHR',.15,m))),('abridor K alto',lambda d,m:m&(d.spK>=Q('spK',.85,m))),('abridor K bajo',lambda d,m:m&(d.spK<=Q('spK',.15,m))),
 ('poder+calor+parque',lambda d,m:m&(d.tf>=80)&(d.pHR>=1.05)&(d.spHR>=Q('spHR',.6,m)))]
FE=[('suma equipos > total',lambda d,m:m&(d.sumeq>=Q('sumeq',.85,m))),('suma equipos < total',lambda d,m:m&(d.sumeq<=Q('sumeq',.15,m))),('F5 alto frente a total',lambda d,m:m&(d.f5r>=Q('f5r',.85,m))),('F5 bajo frente a total',lambda d,m:m&(d.f5r<=Q('f5r',.15,m))),('Wrigley fuera>=5',lambda d,m:m&(d.sede=='Wrigley Field')&(d.vien>=5)),('Wrigley dentro>=5',lambda d,m:m&(d.sede=='Wrigley Field')&(d.vien<=-5))]
for n,ts in G.items():
    m=d.tipo.isin(ts); fam=FA+(FP if ts[0] in PIT else FE if n=='eq' or 'Team' in n or '1st' in n else FB)
    for a,fn in fam:
        mk=fn(d,m)
        for s in 'ou':
            for pr in('ap','ult'): ev(d,f'{n}: {a}',mk,s,pr)
    for u in(.03,.05):
        for s in 'ou': ev(d,f'{n}: sube {u}',m&(d.mv>=u),s,'ult'); ev(d,f'{n}: baja {u}',m&(d.mv<=-u),s,'ult')
f,pa=informe(minE=200,minL=80,top=25); print('--- PASAN'); print(pa.round(3).to_string()); f.to_csv(f'sig_{l}.csv',index=False)
