"""Fase B, fútbol esport de Kalshi. Uso: python3 -I faseb_futbol.py [carpeta] [ABRE]. Reglas en PROTOCOLO_FUTBOL.md."""
import sys,json,gzip,re,collections,datetime,zoneinfo,os
import numpy as np
NY=zoneinfo.ZoneInfo('America/New_York'); ME={m:i+1 for i,m in enumerate('JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split())}
D='/home/user/ag_datos/ola5/ebasket/'; A_=[a for a in sys.argv[1:] if a not in('ABRE','SINENMIENDA')]; DD=A_[0] if A_ else D+'kal/'; S='KXESOCCERGAME'
N1,CIE=15000,datetime.datetime(2026,12,12,tzinfo=NY).timestamp(); PRE=6; HZ=.08
lee=lambda f:(json.loads(l) for l in gzip.open(f,'rt'))
def iso(s):
    try: return datetime.datetime.fromisoformat(s.replace('Z','+00:00')).timestamp()
    except Exception: return None
# ---------- carga con poca memoria: velas como float32 (minuto desde el inicio, comprador, vendedor, volumen), de −40 a +25
ev=collections.defaultdict(list)
for m in lee(DD+f'mercados_{S}.jsonl.gz'): ev[m['event_ticker']].append((m['ticker'],m['yes_sub_title'],m['result'],m['close_time']))
L=[];mal=collections.Counter();de={}
for e,ms in ev.items():
    m=re.match(S+r'-(\d\d)([A-Z]{3})(\d\d)(\d\d)(\d\d)',e); eq=[x for x in ms if x[1]!='Tie']; ti=[x for x in ms if x[1]=='Tie']
    if not m or len(eq)!=2 or len(ti)!=1: mal['forma']+=1; continue
    if [x[2] for x in ms].count('yes')!=1 or [x[2] for x in ms].count('no')!=2: mal['anulado']+=1; continue
    L.append(dict(ev=e,t=datetime.datetime(2000+int(m[1]),ME[m[2]],int(m[3]),int(m[4]),int(m[5]),tzinfo=NY).timestamp(),ms=(eq[0],ti[0],eq[1]),fin=iso(ms[0][3] or '')))
del ev; L.sort(key=lambda r:(r['t'],r['ev'])); ix={r['ev']:r for r in L}
for h in lee(DD+f'hitos_{S}.jsonl.gz'):
    r=ix.get(h['ev'])
    if not r: continue
    t=re.match(r'(?:[^:]+: )?(.*) \((.*?)\) vs\.? (.*) \((.*?)\)$',h.get('tit') or '')
    if t and r['ms'][0][1]==f'{t[3]} ({t[4]})': r['ms']=r['ms'][::-1]
    z=iso(h.get('fin') or ''); r['reloj']='SINENMIENDA' in sys.argv or bool(z and 9<=(z-r['t'])/60<=18)
    v=h.get('vivo') or {}; q=lambda k:[x for _,x in sorted((v.get(k) or {}).items())]; a,b=q('home_periods'),q('away_periods')
    if len(a)>=2 and len(b)>=2: r['ht']=(a[0],b[0]); r['ft']=(v.get('home_score'),v.get('away_score'))
pl=lambda s:(re.search(r'\(([^()]*)\)$',s) or [0,s])[1]
for i,r in enumerate(L):
    r['a'],r['b']=pl(r['ms'][0][1]),pl(r['ms'][2][1]); r['y']=[x[2] for x in r['ms']].index('yes'); r['v']=[None]*3; r['ep']=2 if r['t']>=CIE else 0 if i<N1 else 1
    for k,x in enumerate(r['ms']): de[x[0]]=(r,k)
    del r['ms']
for t,v in lee(DD+f'velas_{S}.jsonl.gz'):
    z=de.get(t)
    if not z: continue
    r,k=z; w=[((c[0]-r['t'])/60,np.nan if c[1] is None else c[1],np.nan if c[2] is None else c[2],c[6]) for c in v if -40<=(c[0]-r['t'])/60<=25]
    if w: r['v'][k]=np.array(w,np.float32)
    # velas del archivo histórico divididas entre 100 de más en la descarga (ver PROTOCOLO.md, punto 10)
    if w and max((c[2] or 0) for c in v)<=.0101: r['v'][k][:,1:3]*=100
del de
E_=np.array([r['ep'] for r in L]); print('partidos',len(L),dict(mal),'tramos',np.bincount(E_,minlength=3),'con marcador',sum('ht' in r for r in L))
# orientación del marcador: una sola para todos, por mayoría en ENTRENO (no se quita ningún partido por su resultado)
c=[(r['ft'][0]>r['ft'][1],r['y']==0) for r in L if r['ep']==0 and 'ft' in r and r['y']!=1 and None not in r['ft'] and r['ft'][0]!=r['ft'][1]]
if c:
    co=np.mean([x==y for x,y in c]); print('marcador coherente con el resultado %.3f'%max(co,1-co))
    if co<.5:
        for r in L:
            if 'ht' in r: r['ht']=r['ht'][::-1]
# ---------- precios
def vela(r,k,m):
    """última vela cerrada en el minuto m (comprador, vendedor, edad)"""
    v=r['v'][k]
    if v is None: return None
    j=int(np.searchsorted(v[:,0],m+.01))-1
    if j<0 or not np.isfinite(v[j,1:3]).all() or v[j,2]<=v[j,1]: return None
    return float(v[j,1]),float(v[j,2]),m-float(v[j,0])
def medios(r,m,edad=3):
    x=[vela(r,k,m) for k in range(3)]
    if any(z is None or z[2]>edad for z in x): return None
    p=np.array([(z[0]+z[1])/2 for z in x]); return p/p.sum() if .85<p.sum()<1.2 else None
def compra(r,k,m,espera):
    """k: 0,1,2 = «sí» de local/empate/visitante; 3 = «no» al empate. Primera vela POSTERIOR a m con volumen y las dos puntas."""
    no=k==3; v=r['v'][1 if no else k]
    if v is None: return None
    for j in range(int(np.searchsorted(v[:,0],m+.5)),len(v)):
        if v[j,0]>m+espera+.01: return None
        b,a,vol=map(float,v[j,1:4])
        if vol>0 and np.isfinite(a) and np.isfinite(b) and 0<a-b<=HZ+1e-6:
            p=1-b if no else a; 
            if not .03<=p<=.97: return None
            f=.07*p*(1-p); g=(r['y']!=1) if no else (r['y']==k); md=1-(a+b)/2 if no else (a+b)/2; return float(g),p+f,p,md
        if espera==1: return None
    return None
# ---------- memoria: fuerza e índice de empate con partidos YA terminados; congelados en cada tramo de examen
elo=collections.defaultdict(float); O=collections.defaultdict(float); Q=collections.defaultdict(float); tot=[0.,0.]; W=np.array([-1.627,-.22]); pend=collections.deque(); UC={}; fz=None; epa=0
def indice(T,a,b):
    O_,Q_,t_=T; B=t_[0]/t_[1] if t_[1]>50 else 1; f=lambda s,k0:(O_.get(s,0)+k0*B)/(Q_.get(s,0)+k0); par=frozenset((a,b))
    ok=Q_.get(a,0)>=10 and Q_.get(b,0)>=10; return ((f(a,30)+f(b,30))/2/B if ok else None),(f(par,15)/B if Q_.get(par,0)>=3 else None)
for r in L:
    while pend and pend[0]['fin'] and pend[0]['fin']<r['t']-PRE*60:
        x=pend.popleft(); u=(1,.5,0)[x['y']]-1/(1+np.exp(-x['d'])); elo[x['a']]+=.08*u; elo[x['b']]-=.08*u
        for s in(x['a'],x['b'],frozenset((x['a'],x['b']))): O[s]+=x['y']==1; Q[s]+=x['pe']
        tot[0]+=x['y']==1; tot[1]+=x['pe']; UC[frozenset((x['a'],x['b']))]=(x['t'],x['y'],x['a'])
    if r['ep']!=epa: fz=(dict(O),dict(Q),list(tot)); epa=r['ep']
    r['d']=elo[r['a']]-elo[r['b']]; r['pe']=float(1/(1+np.exp(-(W[0]+W[1]*r['d']**2)))); r['ij'],r['ip']=indice(fz or (O,Q,tot),r['a'],r['b'])
    u=UC.get(frozenset((r['a'],r['b']))); r['uc']=(u[1] if u[2]==r['a'] else 2-u[1]) if u and r['t']-u[0]<43200 else None
    r['pm']=medios(r,-PRE,10)
    if r['fin']: pend.append(r)
cj=np.quantile([r['ij'] for r in L if r['ep']==0 and r['ij']],[1/3,2/3,.9]); cp=np.quantile([r['ip'] for r in L if r['ep']==0 and r['ip']] or [0,0],[1/3,2/3]); print('cortes índice jugador',cj.round(3),'pareja',cp.round(3),'con precio previo',sum(r['pm'] is not None for r in L))
# minuto TH en que el descanso ya pasó: el primero (8-11) en que el que gana por ≥2 al descanso vale más que antes en ≥95 % de ENTRENO. No mira ganancias.
TH=11
for m in(8,9,10,11):
    z=[medios(r,m)[0 if r['ht'][0]>r['ht'][1] else 2]>r['pm'][0 if r['ht'][0]>r['ht'][1] else 2] for r in L if r['ep']==0 and 'ht' in r and abs(r['ht'][0]-r['ht'][1])>=2 and r['pm'] is not None and medios(r,m) is not None]
    if z: print('min',m,'sube el que gana por 2+: %.3f'%np.mean(z),len(z))
    if z and np.mean(z)>=.95: TH=m; break
print('TH',TH)
# ---------- pruebas
RES=[]; DIAS=np.array([int((r['t']-5*3600)//86400) for r in L])
def res(B):
    if len(B)<2: return dict(n=len(B),roi=0.,z=0.,p=0.,ac=0.,c6=0.,c8=0.)
    X=np.array([b[1:] for b in B]); d=DIAS[[b[0] for b in B]]; g,c,p,md=X.T; roi=(g-c).sum()/c.sum(); _,dd=np.unique(d,return_inverse=True); e=np.bincount(dd,g-c-roi*c); n=len(e)
    return dict(n=len(B),roi=roi,z=roi*c.sum()/np.sqrt((e**2).sum()*n/max(n-1,1)) if (e**2).sum()>0 else 0.,p=p.mean(),ac=g.mean(),c6=g.sum()/(md*1.06).sum()-1,c8=g.sum()/(md*1.08).sum()-1)
def prueba(nom,f,espera=1):
    T=[[],[],[]]
    for i,r in enumerate(L):
        x=f(r)
        if x is None: continue
        y=compra(r,x[0],x[1],espera)
        if y: T[r['ep']].append((i,*y))
    R=[res(T[0]),res(T[1])]; ps=all(x['n']>=100 and x['roi']>0 and x['z']>=1 for x in R); RES.append((nom,T,ps))
    print(f'{nom:60s}',' | '.join(f"n{x['n']:5d} {100*x['roi']:+6.1f}% z{x['z']:+5.2f} acierta {100*x['ac']:4.1f} cuota {1/x['p'] if x['p'] else 0:5.2f} casa6 {100*x['c6']:+5.1f} casa8 {100*x['c8']:+5.1f}" for x in R),'<<< PASA' if ps else '',flush=True)
P5=lambda n,f:prueba(n,lambda r:None if r['pm'] is None or (k:=f(r)) is None else (k,-PRE),5)
fv=lambda r:0 if r['pm'][0]>=r['pm'][2] else 2
print('\n== PREVIAS')
P5('A1 empate, índice de jugadores en el tercio alto',lambda r:1 if r['ij'] and r['ij']>cj[1] else None)
P5('A2 empate, índice en el 10 % más alto',lambda r:1 if r['ij'] and r['ij']>cj[2] else None)
P5('A3 empate, índice de la pareja en el tercio alto',lambda r:1 if r['ip'] and r['ip']>cp[1] else None)
P5('A4 NO empate, índice en el tercio bajo',lambda r:3 if r['ij'] and r['ij']<=cj[0] else None)
for u in(0.,.02):
    def g(r,u=u):
        x=vela(r,1,-PRE)
        if r['ij'] and x and r['pm'][1]*r['ij']-x[1]-.07*x[1]*(1-x[1])>u: return 1
    P5(f'A5 empate, precio × índice supera el coste en {u}',g)
for lo,hi in((0,.5),(.5,.6),(.6,.7),(.7,1)):
    w=lambda r:lo<=max(r['pm'][0],r['pm'][2])<hi
    P5(f'B favorito {lo}-{hi}',lambda r:fv(r) if w(r) else None); P5(f'B no favorito (favorito {lo}-{hi})',lambda r:2-fv(r) if w(r) else None); P5(f'B empate (favorito {lo}-{hi})',lambda r:1 if w(r) else None)
hr=lambda r:datetime.datetime.fromtimestamp(r['t'],NY).hour//6
for h in range(4):
    for nm,k in(('favorito',lambda r:fv(r)),('no favorito',lambda r:2-fv(r)),('empate',lambda r:1)): P5(f'C {6*h}-{6*h+6} h NY {nm}',lambda r:k(r) if hr(r)==h else None)
P5('D cruce repetido: ganador del anterior',lambda r:r['uc'] if r['uc'] in(0,2) else None); P5('D cruce repetido: perdedor del anterior',lambda r:2-r['uc'] if r['uc'] in(0,2) else None)
P5('D cruce repetido: empate tras empate',lambda r:1 if r['uc']==1 else None); P5('D cruce repetido: empate tras no empate',lambda r:1 if r['uc'] in(0,2) else None)
print('\n== DESCANSO (marcador de la 1.ª parte)')
def dsc(r,tipo):
    """devuelve (líder 0/2 o None) si la situación encaja y el precio la confirma (partido no retrasado)"""
    if 'ht' not in r or r['pm'] is None or not r.get('reloj'): return None
    h,a=r['ht']; 
    if not tipo(max(h,a),min(h,a)): return None
    m=medios(r,TH)
    if m is None: return None
    if h==a: return 'e'
    l=0 if h>a else 2; return l if m[l]>r['pm'][l] else None
def Q_(n,tipo,que):
    def f(r):
        l=dsc(r,tipo)
        if l is None: return None
        k=que(r,l); return None if k is None else (k,TH)
    prueba(n,f)
for nm,t in(('0-0',lambda x,y:x==y==0),('1-1',lambda x,y:x==y==1),('2-2 o más',lambda x,y:x==y>=2)):
    Q_(f'E {nm} → empate',t,lambda r,l:1); Q_(f'E {nm} → favorito previo',t,lambda r,l:fv(r)); Q_(f'E {nm} → no favorito previo',t,lambda r,l:2-fv(r))
for nm,t in(('1-0',lambda x,y:(x,y)==(1,0)),('2-1',lambda x,y:(x,y)==(2,1)),('3-2 o más, por uno',lambda x,y:x-y==1 and y>=2),('por dos',lambda x,y:x-y==2)):
    Q_(f'E {nm} → el que gana',t,lambda r,l:l); Q_(f'E {nm} → empate',t,lambda r,l:1); Q_(f'E {nm} → el que pierde',t,lambda r,l:2-l)
t3=lambda x,y:x-y>=3; Q_('E por tres o más → el que gana',t3,lambda r,l:l); Q_('E por tres o más → el que pierde',t3,lambda r,l:2-l)
emp=lambda x,y:x==y; Q_('F empatados al descanso, índice alto → empate',emp,lambda r,l:1 if r['ij'] and r['ij']>cj[1] else None); Q_('F empatados al descanso, índice bajo → NO empate',emp,lambda r,l:3 if r['ij'] and r['ij']<=cj[0] else None)
Q_('F uno arriba, índice alto → empate',lambda x,y:x-y==1,lambda r,l:1 if r['ij'] and r['ij']>cj[1] else None)
print('\n== TRAS UN GOL (salto del precio en un minuto; primer salto del partido)')
for u in(.10,.20):
    for r in L:
        r['g']=None; a=medios(r,0,1)
        for m in range(1,11):
            b=medios(r,m,1)
            if a is not None and b is not None:
                x=b-a; k=0 if x[0]>x[2] else 2
                if x[k]>=u and x[2-k]<0: r['g']=(k,m); break
            a=b
    for lag in(0,1,2):
        for nm,k in(('el que marca',lambda g:g[0]),('empate',lambda g:1),('el que encaja',lambda g:2-g[0])): prueba(f'G salto ≥ {u}, compra {lag+1} vela(s) después → {nm}',lambda r:(k(r['g']),r['g'][1]+lag) if r['g'] else None)
print('\n== FINAL')
for m in(8,10):
    for r in L: r['m']=medios(r,m,1) if r.get('reloj') else None
    for u in(.8,.9): prueba(f'H min {m}: va por encima de {u} → él',lambda r:None if r['m'] is None or max(r['m'][0],r['m'][2])<u else (0 if r['m'][0]>r['m'][2] else 2,m))
    prueba(f'H min {m}: lado por debajo de .15 → él',lambda r:None if r['m'] is None or min(r['m'][0],r['m'][2])>.15 else (0 if r['m'][0]<r['m'][2] else 2,m))
    prueba(f'H min {m}: apretado (ninguno > .55) → empate',lambda r:None if r['m'] is None or max(r['m'])>.55 else (1,m))
    prueba(f'H min {m}: apretado (ninguno > .55) → mejor de los dos',lambda r:None if r['m'] is None or max(r['m'])>.55 else (0 if r['m'][0]>=r['m'][2] else 2,m))
# ---------- azar: se cambia el signo de la ganancia centrada de cada día entero (las mismas monedas para todas las variantes)
rng=np.random.default_rng(1); nd=DIAS.max()-DIAS.min()+1
def tabla(k):
    G=np.zeros((len(RES),nd)); C=np.zeros(len(RES)); N=np.zeros(len(RES))
    for j,(_,T,_) in enumerate(RES):
        if len(T[k])<2: continue
        X=np.array([b[1:3] for b in T[k]]); g=X[:,0]-X[:,1]; roi=g.sum()/X[:,1].sum(); G[j]=np.bincount(DIAS[[b[0] for b in T[k]]]-DIAS.min(),g-roi*X[:,1],nd); N[j]=len(X)
    return G,N
(Ga,Na),(Gb,Nb)=tabla(0),tabla(1); sd=lambda G:np.sqrt((G**2).sum(1))+1e-9; c=[]
for _ in range(1000):
    s=rng.choice([-1,1],nd); c.append(((Ga@s/sd(Ga)>=1)&(Gb@s/sd(Gb)>=1)&(Na>=100)&(Nb>=100)).sum())
ps=[x for x in RES if x[2]]; print('\nvariantes',len(RES),'pasan',len(ps),'· por azar sin costes',round(np.mean(c),2),'(máx. 95 %:',int(np.quantile(c,.95)),')',[x[0] for x in ps])
if 'ABRE' in sys.argv and ps:
    print('\n== CIEGO (una sola vez)'); al=.05/len(ps); M=[]
    G=np.zeros((len(ps),nd))
    for j,x in enumerate(ps):
        X=np.array([b[1:3] for b in x[1][2]]); g=X[:,0]-X[:,1]; roi=g.sum()/X[:,1].sum(); G[j]=np.bincount(DIAS[[b[0] for b in x[1][2]]]-DIAS.min(),g-roi*X[:,1],nd)
    q=np.quantile([(G@rng.choice([-1,1],nd)/sd(G)).max() for _ in range(5000)],.95); lim=max(2.5,q); print('listón z',round(lim,2))
    for x in ps:
        r=res(x[1][2]); print(x[0],{k:round(float(v),3) for k,v in r.items()},'APRUEBA' if r['n']>=100 and r['roi']>=.03 and r['z']>=lim else 'no')
