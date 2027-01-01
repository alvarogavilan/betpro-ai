"""K1: bloque D2. Polymarket contra Kalshi en el ganador (NBA y tenis). Señal con lo visto en T; compra en la vela SIGUIENTE (Kalshi) o en la operación real siguiente (Polymarket)."""
import json,gzip,subprocess,sys,re,bisect,unicodedata,datetime as dt,os,polars as pl; sys.path.insert(0,'/home/user/ag_datos/ola4/polymarket'); from comun4 import *
B='https://github.com/alvarogavilan/betpro-ai/releases/download/'; nor=lambda s: re.sub(r'[^a-z ]','',unicodedata.normalize('NFKD',(s or '').lower().replace('-',' ')).encode('ascii','ignore').decode()).strip()
M=pl.read_parquet(T+'/M.parquet').filter(pl.col('gi')>=INI); F=pl.read_parquet(T+'/F5.parquet').filter(pl.col('cp')<0); fa=pl.read_parquet(T+'/fases.parquet')
V={}   # clave -> lista (ts_fin, bid, ask)
for l in open(T+'/kg.jsonl'):
    d=json.loads(l); V[d['k']]=[(h[0],h[1]/100 if h[1] is not None else None,h[2]/100 if h[2] is not None else None) for h in d['h']]
MES={m:i+1 for i,m in enumerate('JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split())}; U=[]
ml=M.filter((pl.col('mt')=='moneyline')&(pl.col('L0')=='eqA')); AL={'GS':'GSW','NO':'NOP','NY':'NYK','SA':'SAS','PHX':'PHO','UTAH':'UTA','WSH':'WAS'}
K={}
for k in V:
    z=k.split('-'); m=re.match(r'(\d\d)([A-Z]{3})(\d\d)([A-Z]+)',z[1]); K.setdefault((dt.date(2000+int(m[1]),MES[m[2]],int(m[3])),z[1]),{})[z[2]]=k
por={}
for (f,e),x in K.items():
    if len(x)==2: por.setdefault(f,[]).append(x)
for mid,k,gi in ml.filter(pl.col('dep')=='nba').select('mid','k','gi').rows():
    z=re.match(r'nba-([a-z]+)-([a-z]+)-(\d{4})-(\d\d)-(\d\d)$',k or '')
    if not z: continue
    a,b=z[1].upper(),z[2].upper(); ig=lambda p,q:p==q or AL.get(p)==q or AL.get(q)==p
    for x in por.get(dt.date(int(z[3]),int(z[4]),int(z[5])),[]):
        q=list(x); 
        if any(ig(a,c) for c in q) and any(ig(b,c) for c in q): U.append((mid,gi,x[next(c for c in q if ig(a,c))],x[next(c for c in q if ig(b,c))]))
nn=len(U); print('NBA: unidos',nn)
# tenis
LQ={}
N={}
p=subprocess.Popen(['curl','-sfL',B+'tenis-fondo/kalshi_mercados.jsonl.gz'],stdout=subprocess.PIPE)
SE=('KXATPMATCH','KXWTAMATCH','KXATPCHALLENGERMATCH','KXWTACHALLENGERMATCH','KXUNITEDCUPMATCH','KXDAVISCUPMATCH')
for l in gzip.open(p.stdout,'rt'):
    if 'MATCH-' not in l[:60]: continue
    d=json.loads(l)
    if d['serie'] in SE: N[d['ticker']]=(d['event_ticker'],nor(d['yes_sub_title'])); LQ[d['ticker']]=d.get('settlement_value_dollars') or {'yes':'1','no':'0'}.get(d.get('result'))
p=subprocess.Popen(['curl','-sfL',B+'tenis-fondo/kalshi_previo.jsonl.gz'],stdout=subprocess.PIPE); E={}
for l in gzip.open(p.stdout,'rt'):
    d=json.loads(l)
    if d['t'] in N and d['h']:
        V[d['t']]=[(d['i']+h[0]*3600,h[1],h[2]) for h in d['h']]; E.setdefault(N[d['t']][0],[]).append((d['t'],N[d['t']][1],d['i']))
NE={}
for tk,(ev,nm) in N.items(): NE.setdefault(ev,{})[tk]=nm
pd={}
for ev,x in E.items():
    if len(x)==1 and len(NE[ev])==2:
        ot=next(t for t in NE[ev] if t!=x[0][0]); V[ot]=[(z[0],1-z[2] if z[2] is not None else None,1-z[1] if z[1] is not None else None) for z in V[x[0][0]]]; x.append((ot,NE[ev][ot],x[0][2]))
    if len(x)==2: pd.setdefault(int(x[0][2]//86400),[]).append(x)
ap=lambda s: nor(s).split()[-1] if nor(s) else ''
for mid,gi,s0,s1 in ml.filter(pl.col('dep')=='tenis').select('mid','gi','s0','s1').rows():
    a,b=ap(s0),ap(s1); h=[]
    for g in(-1,0,1):
        for x in pd.get(gi//86400+g,[]):
            n=[y[1].split()[-1] if y[1] else '' for y in x]
            if {a,b}==set(n) and a!=b and abs(x[0][2]-gi)<12*3600: h.append((x[0][0],x[1][0]) if n[0]==a else (x[1][0],x[0][0]))
    if len(h)==1: U.append((mid,gi,*h[0]))
print('tenis: unidos',len(U)-nn)
Fd={(m,c):(lp,age,e0,e1) for m,c,lp,age,e0,e1 in F.filter(pl.col('cp').is_in([-360,-60])).join(pl.DataFrame({'mid':[u[0] for u in U]},schema={'mid':pl.Int32}),on='mid',how='semi').select('mid','cp','lp','age','e0','e1').rows()}
R=[];dif=[]; kc=lambda a:a+.07*a*(1-a)
for mid,gi,k0,k1 in U:
    for cp in(-360,-60):
        x=Fd.get((mid,cp)); 
        if not x or x[1]>3600: continue
        Tt=gi+cp*60
        for s,kk in((0,k0),(1,k1)):
            v=V[kk]; i=bisect.bisect_right([z[0] for z in v],Tt+1)-1
            if i<0 or Tt-v[i][0]>7200 or i+1>=len(v) or v[i+1][0]>gi+60: continue
            b,a=v[i][1],v[i][2]; a2=v[i+1][2]; 
            if not a or not b or a-b>.06: continue
            pp=x[0] if s==0 else 1-x[0]; e=x[2+s]; dif.append((cp,pp-(a+b)/2))
            for u in(0,.02,.04,.06):
                if pp-kc(a)>=u and a2 and .05<=a2<=.95: R.append((mid,cp,s,u,'compra en Kalshi',kc(a2),float(LQ[kk]) if LQ.get(kk) not in(None,'') else None))
                if e and (a+b)/2-coste(pp)>=u and .05<=e<=.95: R.append((mid,cp,s,u,'compra en Polymarket',coste(e),None))
import numpy as np
for cp in(-360,-60): z=np.array([d for c,d in dif if c==cp]); print(f'diferencia Polymarket − centro de Kalshi a {cp} min: n {len(z)}, media {100*z.mean():+.2f} pts, media en valor absoluto {100*np.abs(z).mean():.2f}, ≥3 pts en {100*(np.abs(z)>=.03).mean():.1f} %')
D=pl.DataFrame(R,schema=dict(mid=pl.Int32,cp=pl.Int16,s=pl.Int8,u=pl.Float64,donde=pl.String,c=pl.Float64,liq=pl.Float64),orient='row').join(M.select('mid','kid','dep','gi','r0','r1'),on='mid').join(fa,on='kid').with_columns(pago=pl.when(pl.col('donde')=='compra en Kalshi').then(pl.coalesce('liq',pl.when((pl.col('dep')=='nba')&(pl.col('s')==0)).then('r0').when(pl.col('dep')=='nba').then('r1'))).otherwise(pl.when(pl.col('s')==0).then('r0').otherwise('r1')),dia=pl.col('gi')//86400).filter(pl.col('pago').is_not_null()).with_columns(ret=pl.col('pago')/pl.col('c')-1)
print('partidos suspendidos (Polymarket paga 0,50) entre las señales de ≥ 4 puntos:',round(100*D.filter(pl.col('u')==.04).select((pl.col('r0')==.5).mean()).item()),'%')
D=pl.concat([D,D.with_columns(dep=pl.lit('TODOS'))]); ok,pas=examen(D,['dep','donde','cp','u'],'D2 · Polymarket contra Kalshi',minE=50,minL=25); print('(en este bloque se enseña con muestra mínima 50/25; aprobar sigue exigiendo 100 en CIEGO)')
pl.Config.set_tbl_rows(60); pl.Config.set_tbl_cols(20); pl.Config.set_tbl_width_chars(180); print(resumen(D.filter(pl.col('fase')<2).with_columns(fase=pl.lit(0)),['dep','donde','cp','u']).sort('dep','donde','cp','u').drop('fase'))
