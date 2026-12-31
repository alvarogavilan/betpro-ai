"""C. Descanso: precio REAL de Polymarket (2026) y cuota ESTIMADA (Poisson). Uso: c_directo.py <X.pkl> <carpeta con altligas__*.gz> <poly.gz> [--ciego]"""
import sys,os,re,gzip,json,glob,difflib,collections,numpy as np,pandas as pd; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from alturas import *
from math import exp,factorial
CIE='--ciego' in sys.argv; X=pd.read_pickle(sys.argv[1]); X=X[X.fin&X.ph.notna()&~X.neu]
F=[]
for f in glob.glob(sys.argv[2]+'/altligas__*.gz'):
    for r in map(json.loads,gzip.open(f,'rt')):
        h,a=r['eq'].get('home'),r['eq'].get('away')
        if not h or not a or not r['fin'] or r['st']!='STATUS_FULL_TIME': continue
        x,y=float(h['pts']),float(a['pts']); g=[(int(re.match(r'\d+',str(d[1])).group()),d[2]==h['id']) for d in r['det'] if d[4] and not d[8] and re.match(r'\d+',str(d[1]))]
        if len(g)!=x+y: continue
        F.append(dict(l=r['l'],t=pd.Timestamp(r['t']),h=h['id'],a=a['id'],hn=h['nom'],an=a['nom'],vc=r['vc'],vn=r['vn'],ph=x,pa=y,h1=float(sum(m<=45 and s for m,s in g)),a1=float(sum(m<=45 and not s for m,s in g))))
Y=pd.DataFrame(F); BAJO=re.compile(r'^(barcelona sc|emelec|guayaquil city|orense|delfin|manta)'); Y['als']=[alt(c) if c else np.nan for c in Y.vc]; gy=Y.hn.map(no).str.match(BAJO); Y.loc[gy|Y.vn.fillna('').map(no).str.contains('banco pichincha|capwell'),'als']=10
hab=Y.groupby('h').als.median(); hab[[i for i,n in Y.drop_duplicates('h').set_index('h').hn.map(no).items() if n.startswith('utc')]]=2750; Y['als']=Y.als.fillna(Y.h.map(hab)); Y['hv']=Y.a.map(hab).fillna(100); Y['D']=Y.als-Y.hv; Y['otro']=False; print('ligas con minutos',len(Y),Y.l.value_counts().to_dict())
I=X[X.l.isin(['conmebol.libertadores','conmebol.sudamericana'])]; Z=pd.concat([I[['l','t','hn','an','ph','pa','h1','a1','D','hv','otro']],Y[['l','t','hn','an','ph','pa','h1','a1','D','hv','otro']]]); Z=Z[Z.h1.notna()&(Z.t>='2025-08-01')]
LI={'lib':'conmebol.libertadores','sud':'conmebol.sudamericana','bol1':'bol.1','ecu1':'ecu.1','per1':'per.1','col1':'col.1','mex':'mex.1'}; G={l:z for l,z in Z.groupby('l')}; P=[]; C=collections.Counter()
QU=re.compile(r'\b(fc|cf|cd|ca|club|se|sc|cs|deportivo|atletico|de|cr|csd|cp|ec|ac|sa|saf|la|el|rj|sp|mg|asociacion|corporacion|social|sociedad)\b'); lim=lambda s:re.sub(r'\s+',' ',QU.sub(' ',no(s))).strip() or no(s); sim=lambda a,b:max(difflib.SequenceMatcher(None,lim(a),lim(b)).ratio(),1. if set(lim(a).split())&set(lim(b).split())-{'universidad','nacional','san','sport','real','independiente','union'} else 0)
for l in gzip.open(sys.argv[3],'rt'):
    r=json.loads(l)
    if r['liga'] not in LI or 'More Markets' in r['titulo']: continue
    ml=[m for m in r['mercados'] if m['tipo']=='moneyline']; 
    if len(ml)<3 or not re.search(r' vs\.? ',r['titulo']): continue
    A,B=re.split(r' vs\.? ',r['titulo'],maxsplit=1); t=pd.Timestamp(r['inicio'],unit='s',tz='UTC'); z=G[LI[r['liga']]]; z=z[(z.t-t).abs()<pd.Timedelta(minutes=95)]; C['poly']+=1
    if not len(z): C['sin fecha']+=1; continue
    s=[min(sim(A,h),sim(B,a)) for h,a in zip(z.hn,z.an)]; j=int(np.argmax(s))
    if s[j]<.6: C['sin nombre']+=1; continue
    e=z.iloc[j]; hm=[m for m in ml if 'draw' not in m['pregunta'].lower()]; hm.sort(key=lambda m:-sim(A,m['pregunta'].replace('Will ','').split(' win')[0])); 
    if len(hm)<2 or abs((e.t-t).total_seconds())>600: C['hora distinta']+=1; continue
    H,V=hm[0],hm[1]
    if H['final'][0]!=(e.ph>e.pa): C['final no cuadra']+=1; continue
    u=lambda m:next((p for a,p in reversed(m['serie']) if 55<=a<=60),np.nan); pr=lambda m:next((p for a,p in reversed(m['serie']) if a<=0),np.nan)
    P.append(dict(e,pH=u(H),pV=u(V),h0=pr(H))); C['ok']+=1
P=pd.DataFrame(P); print(dict(C),P.l.value_counts().to_dict()); P['f']=np.where(P.t<'2026-05-01',1,np.where(P.t<'2026-09-01',2,3))
def gan(p,w): c=p+.015; ok=(p>.03)&(p<.97); r=np.where(w,1.,0.)/(c+.03*c*(1-c))-1; return np.where(ok,r,np.nan)
P['HG']=gan(P.pH,P.ph>P.pa); P['NV']=gan(1-P.pV,P.ph>=P.pa); hd=P.h1-P.a1; L=P.hv<=1000; AL=L&(P.D>=2000); CT=P.D.abs()<500
def tx(u): u=u.dropna(); n=len(u); return f'n {n:3d} ROI {u.mean()*100:+6.1f} % z {u.mean()/(u.std()/n**.5):+.2f}' if n>4 else f'n {n}'
zz=lambda u:u.mean()/(u.std()/len(u)**.5) if len(u)>4 else 0
print('\nPRECIO REAL (Polymarket) al descanso')
for amb,o in(('entre países',P.otro),('dentro de liga',~P.otro.astype(bool))):
    for n,k,c in(('empate → local',hd==0,'HG'),('local pierde por 1 → no gana el visitante',hd==-1,'NV'),('siempre → local',hd>-99,'HG')):
        q=P[AL&o&k]; a,b=q[q.f==1][c].dropna(),q[q.f==2][c].dropna(); j=pd.concat([a,b]); ok=len(a)>0 and len(b)>0 and a.mean()>0 and b.mean()>0 and zz(j)>=1; ct=P[CT&o&k&(P.f<3)][c]
        print(f'  {amb} · {n}: ENTRENO {tx(a)} | ELEGIR {tx(b)} | 1+2 {tx(j)} | control {tx(ct)}{" → PASA" if ok else ""}'); 
        if CIE and ok: print('      CIEGO',tx(q[q.f==3][c]),'| TODO',tx(q[c]))
# estimado
print('\nCUOTA ESTIMADA (Poisson de la cuota previa; 45 % de los goles antes del descanso; margen 6 %)'); E=X[X.otro&X.mh.notna()&X.mx.notna()&X.ma.notna()&X.h1.notna()].copy(); po=lambda l,n=9:np.array([exp(-l)*l**k/factorial(k) for k in range(n)])
def lam(mh,mx,ma,to):
    s=1/mh+1/mx+1/ma; ph,pa=1/mh/s,1/ma/s; T=to if to==to else 2.4; T=T-.05; b=(9,0)
    for d in np.linspace(-2.6,2.6,105):
        a_=max(.1,(T+d)/2); c_=max(.1,(T-d)/2); M=np.outer(po(a_),po(c_)); w,l=np.tril(M,-1).sum(),np.triu(M,1).sum(); e=abs((w-l)-(ph-pa)); b=min(b,(e,d))
    return max(.1,(T+b[1])/2),max(.1,(T-b[1])/2)
R=[]
for r in E.itertuples():
    a_,c_=lam(r.mh,r.mx,r.ma,r.to); M=np.outer(po(a_*.55),po(c_*.55)); d=int(r.h1-r.a1); i,k=np.indices(M.shape); g=i-k; R.append((M[g+d>0].sum(),M[g>0].sum(),M[g+d>=0].sum()))
E[['qG','q2','qN']]=R; hd=E.h1-E.a1; g2=(E.ph-E.h1)-(E.pa-E.a1); E['G']=E.ph>E.pa; E['S']=g2>0; E['N']=E.ph>=E.pa; A1=(E.hv<=1000)&(E.D>=2000); CT=E.D.abs()<500
for n,k,p,w in(('empate → gana el local',hd==0,'qG','G'),('pierde por 1 → no gana el visitante',hd==-1,'qN','N'),('pierde → gana la 2.ª parte',hd<0,'q2','S'),('siempre → el local gana la 2.ª parte',hd>-99,'q2','S')):
    for m,q in(('ALTURA',E[A1&k]),('control',E[CT&k])):
        c=1/(q[p]*1.06); u=pd.Series(np.where(q[w],c-1,-1.)); u26=u[(q.t>='2026-01-01').values]; print(f'  {n} · {m}: sale {q[w].mean()*100:.1f} % · modelo {q[p].mean()*100:.1f} % · {tx(u)}',f'· 2026: n {len(u26)} {u26.sum()*50:+.0f} €' if m=='ALTURA' else '')

# Desglose del único que destaca (posterior a verlo: descriptivo, no es prueba) y 1.ª parte como contraste
R=[]
for r in E.itertuples():
    a_,c_=lam(r.mh,r.mx,r.ma,r.to); M=np.outer(po(a_*.45),po(c_*.45)); i,k=np.indices(M.shape); R.append((M[i>k].sum(),(a_+c_)*.55,a_*.55,c_*.55))
E[['q1','t2','l2','v2']]=R; E['F']=E.h1>E.a1; print('\nResultado de cada parte, visitante de llano y D ≥ 2.000 (cuota ESTIMADA)')
fa=np.where(E.t<'2023-07-01',1,np.where(E.t<'2025-07-01',2,3))
for n,p,w in(('1.ª parte','q1','F'),('2.ª parte','q2','S')):
    for m in(6,8,10): print(' ',n,f'margen {m} %:',' | '.join(f'{t} {tx(pd.Series(np.where(z[w],1/(z[p]*(1+m/100))-1,-1.)))}' for t,z in(('ENTRENO',E[A1&(fa==1)]),('ELEGIR',E[A1&(fa==2)]),('CIEGO',E[A1&(fa==3)]),('TODO',E[A1]),('2026',E[A1&(E.t>='2026-01-01')]))))
z=E[A1]; print('  goles 2.ª parte: reales',round(((z.ph-z.h1)+(z.pa-z.a1)).mean(),2),'· modelo',round(z.t2.mean(),2),'| local',round((z.ph-z.h1).mean(),2),'/',round(z.l2.mean(),2),'| visitante',round((z.pa-z.a1).mean(),2),'/',round(z.v2.mean(),2)); z=E[CT]; print('  control: reales',round(((z.ph-z.h1)+(z.pa-z.a1)).mean(),2),'· modelo',round(z.t2.mean(),2),'| local',round((z.ph-z.h1).mean(),2),'/',round(z.l2.mean(),2),'| visitante',round((z.pa-z.a1).mean(),2),'/',round(z.v2.mean(),2))
