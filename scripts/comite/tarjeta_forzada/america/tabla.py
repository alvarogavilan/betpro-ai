"""Una fila por jugador y partido, solo con lo que se sabía antes. Uso: tabla.py <carpeta con tarjamer__*.gz>  → tabla.pkl"""
import sys,gzip,json,glob,re,collections as C,numpy as np,pandas as pd,datetime as dt
P=sys.argv[1]; M=[]
CL='conmebol.libertadores conmebol.sudamericana'.split(); U={'bra.1':3,'bra.2':3,**{c:3 for c in CL},'arg.1':5,'arg.copa_lpf':5,'col.1':5,'mex.1':5,'usa.1':5}
for f in sorted(glob.glob(P+'/tarjamer__*.gz')):
    for l in gzip.open(f,'rt'):
        d=json.loads(l)
        if len(d['eq'])==2 and(d['fin'] or d.get('j')): M.append(d)
M.sort(key=lambda d:(d['f'],d['ev'])); print('partidos',len(M),C.Counter(d['l'] for d in M))
def elim(d): return bool(re.search('round-of|quarter|semi|final|knockout|playoff|octavos',str(d['fase']))) 
def torneo(d):
    """clave en la que corre la cuenta de amarillas; None = fuera (liguillas donde se borra)"""
    l,y,f=d['l'],d['y'],str(d['fase']); mes=int(d['f'][5:7])
    if l=='col.1': return (l,y,1 if y==2020 or(f.startswith('apertura') or not re.match('clausura|finalizacion|playoffs',f)) else 2)
    if l in('mex.1','arg.1','arg.copa_lpf','usa.1'): return (l,y,f) if not elim(d) else None
    if l in CL: return (l,y) if not elim(d) else None
    return (l,y)
mi=lambda k:int(re.match(r'(\d+)',k[3] or '0').group(1)) if re.match(r'(\d+)',k[3] or '') else int((k[2] or 0)//60)
# calendarios
ts=lambda s:pd.Timestamp(s).tz_convert(None); cal=C.defaultdict(list); con=C.defaultdict(list); clubs=C.defaultdict(set)
for d in M:
    d['t']=ts(d['f']); d['k_']=torneo(d); h,a=d['eq']['home'][0],d['eq']['away'][0]; d['el_']=elim(d)
    if d['l'] in CL: con[h].append((d['t'],d['el_'])); con[a].append((d['t'],d['el_']))
    if d['k_']: cal[d['k_'],h].append((d['t'],a,d['ev'])); cal[d['k_'],a].append((d['t'],h,d['ev'])); clubs[d['k_']]|={h,a}
E=C.defaultdict(lambda:1500.); npj=C.Counter(); py,pm=C.Counter(),C.Counter(); sy,sm=C.Counter(),C.Counter(); am=C.Counter(); pos={}; au,an=C.Counter(),C.Counter(); lu,ln=C.Counter(),C.Counter(); lim=C.Counter(); bon=C.Counter(); R=[]; falta=C.defaultdict(lambda:[0,0]); pend={}; gm=C.Counter(); jorn=C.Counter()
LE={'arg.copa_lpf':'arg.1'}; g0=lambda p:p[0] if p else '?'
def grupo(p): return 'G' if p=='G' else 'D' if p and(p.startswith('CD') or p in('LB','RB','D','SW') or p.startswith('LWB') or p.startswith('RWB')) else 'M' if p and 'M' in p else 'F' if p and p!='SUB' else None
for d in M:
    if not d.get('j'): continue
    l,k=d['l'],d['k_']; el=LE.get(l,l); h,a=d['eq']['home'][0],d['eq']['away'][0]; K=d['k']; gl,gv=[int(float(d['eq'][x][2] or 0)) for x in('home','away')]
    A=[(mi(x),x[5][0]) for x in K if x[0]=='yellow-card' and x[5]]; ro={x[5][0]:mi(x) for x in K if 'red' in x[0] and x[5]}; am1={}
    for m,i in A: am1.setdefault(i,m)
    en,sa={},{}
    for x in K:
        if x[0]=='substitution' and len(x[5])>1: en[x[5][0]]=mi(x); sa[x[5][1]]=mi(x)
    G=[(mi(x),x[4]) for x in K if 'goal' in x[0] or 'penalty---scored' in x[0]]
    gm['cuadra']+=(sum(t==h for _,t in G),sum(t==a for _,t in G))==(gl,gv); gm['n']+=1
    arb=d['arb'][0][0] if d.get('arb') else None; ml=(lu[el]+100*4.8)/(ln[el]+100); ar=(au[arb]+10*ml)/(an[arb]+10) if arb else ml
    fila={}
    for s,c,r in(('home',h,a),('away',a,h)):
        z=dict(ev=d['ev'],l=l,y=d['y'],f=d['t'],k=k,c=c,r=r,casa=int(s=='home'),ec=E[el,c],er=E[el,r],pj=min(npj[el,c],npj[el,r]),jor=jorn[k,c],arb=np.log(ar/ml)+np.log(ml),qa=0)
        if k:
            v=sorted((-E[el,x],x) for x in clubs[k]); n=len(v); ix={x:i/n for i,(_,x) in enumerate(v)}; ca=cal[k,c]; i=[x[2] for x in ca].index(d['ev']); z['qc'],z['qr']=ix[c],ix[r]
            for j in(1,2):
                if i+j<len(ca): z[f'q{j}']=ix[ca[i+j][1]]; z[f't{j}']=ca[i+j][0]
            if i+1<len(ca):
                t1=ca[i+1][0]; w=[e for t,e in con.get(c,[]) if t>d['t'] and abs((t-t1).total_seconds())<=4.3*86400]; z['cont'],z['contel']=int(bool(w)),int(any(w)); z['s1']=ca[i+1][2]
            z['resta']=len(ca)-i-1
        fila[s]=z
    J={x[0]:x for x in d['j']}; dentro=set(J)
    for i,m in am1.items(): # tarjeta en el banquillo: también suma
        if i not in dentro and k: am[k,i]+=0 if i in ro else 1
    for x in d['j']:
        i,s=x[0],x[2]; z=fila[s]; tit=x[3]; en0=0 if tit else en.get(i); y=int((x[6] or 0)>0 or i in am1); red=int((x[7] or 0)>0 or i in ro); doble=int(red and not (x[6] or 0) and i in am1)
        g=grupo(x[4]); 
        if g: pos[i]=g
        m0=.0022; sal=min(sa.get(i,95),ro.get(i,95)); mn=max(0,min(sal,90)-(en0 or 0)) if en0 is not None else None
        rr=dict(z,i=i,nom=x[1],tit=tit,pos=pos.get(i,'?'),en=en0,sa=sal if not(x[5] and i not in sa) else None,y=y,red=red,doble=doble,m=am1.get(i),lleva=am[k,i] if k else None,tasa=np.log((py[i]+900*m0)/(pm[i]+900)),ts=np.log((sy[el,d['y'],i]+600*m0)/(sm[el,d['y'],i]+600)),xm=pm[i],bon=bon[k,i],txt=next((q[6] for q in K if q[0]=='yellow-card' and q[5][:1]==[i]),''))
        for T in(70,80):
            dentro_=en0 is not None and en0<T and rr['sa'] is not None and rr['sa']>=T and not(i in am1 and am1[i]<T) and not(y and i not in am1) and not(i in ro and ro[i]<T)
            rr[f'd{T}']=int(dentro_); rr[f'yd{T}']=int(dentro_ and i in am1 and am1[i]>=T); q=[t for t_,t in G if t_<T]; rr[f'dif{T}']=(q.count(z['c'])-q.count(z['r']))
        R.append(rr)
        # memorias, después de escribir la fila
        py[i]+=y; pm[i]+=mn or 45; sy[el,d['y'],i]+=y; sm[el,d['y'],i]+=mn or 45
        if k:
            antes=am[k,i]; am[k,i]+=int(y and not doble)
            if l=='usa.1':   # incentivo de buena conducta: cinco partidos seguidos limpios restan una, máx. 3
                if y or red: lim[k,i]=0
                else:
                    lim[k,i]+=1
                    if lim[k,i]==5: lim[k,i]=0; b=bon[k,i]<3 and am[k,i]>0; am[k,i]-=int(b); bon[k,i]+=int(b)
    ta=len(am1)
    if arb: au[arb]+=ta; an[arb]+=1
    lu[el]+=ta; ln[el]+=1; jorn[k,h]+=1; jorn[k,a]+=1; npj[el,h]+=1; npj[el,a]+=1
    s=1 if gl>gv else .5 if gl==gv else 0; q=20*(s-1/(1+10**(-(E[el,h]+65-E[el,a])/400))); E[el,h]+=q; E[el,a]-=q
T=pd.DataFrame(R); T['k']=T.k.map(lambda v:'|'.join(map(str,v)) if v else None); print('goles que cuadran',gm['cuadra']/gm['n'])
u=T.l.map(U); T['U']=u; T['mod']=np.where(T.lleva.notna(),T.lleva%u,np.nan); T['ap']=(T['mod']==u-1)&T.lleva.notna()
us=T.l=='usa.1'; T.loc[us,'ap']=T.lleva[us].isin([4,7,10,12]); T['lim_']=T.ap&(T.y==1)&(T.doble==0)
# comprobación del reglamento: ¿falta al siguiente partido quien llega al umbral?
J=set(zip(T.ev,T.i)); T['juega1']=[(s,i) in J for s,i in zip(T.s1,T.i)]; V=T[T.s1.notna()&(T.y==1)&(T.red==0)&(T.tit==1)]
print('ausencia en el siguiente partido tras amarilla (titulares, sin roja), según las que llevaba antes'); print((1-V.pivot_table(index='l',columns='lleva',values='juega1')).round(2).iloc[:,:14].to_string()); print(V.pivot_table(index='l',columns='lleva',values='juega1',aggfunc='size').iloc[:,:14].to_string())
T.to_pickle(P+'/tabla.pkl'); print(T.shape,T.memory_usage(deep=True).sum()/1e6)
