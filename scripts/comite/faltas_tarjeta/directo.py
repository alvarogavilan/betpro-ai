"""Parte 1: convierte el relato en (a) una línea por falta y (b) fotos cada 10 minutos (con desfase al azar por partido) de quien está en el campo sin tarjeta.
Uso: directo.py <carpeta>. Escribe Fa.pkl y Fo.pkl. El ajuste está en modelo.py."""
import sys,gzip,json,glob,re,zlib,unicodedata,difflib,numpy as np,pandas as pd
D=sys.argv[1]; RF=re.compile(r'^(?:Foul|Hand ?ball|Dangerous play|Penalty conceded) by (.+?) \((.+)\)(?: after a .*| with a hand ball.*)?\.?$')
Fa=[]; Fo=[]; st=dict(part=0,sin=0,faltas=0,sinnom=0,tar=0,cam=0); lap=[]
nz=lambda n:unicodedata.normalize('NFKD',n.replace('ø','o').replace('ß','ss').replace('ı','i').replace('ł','l').replace('đ','d')).encode('ascii','ignore').decode().lower().replace('-',' ')
class Nom:   # nombre del relato → jugador de la alineación (exacto, sin acentos, apellido único o parecido; siempre dentro de su equipo)
    def __init__(o,j): o.j=j; o.e={}; [o.e.setdefault(x[1],x) for x in j]; o.n={}; [o.n.setdefault(nz(x[1]),x) for x in j]
    def get(o,n,h=None):
        if n in o.e: return o.e[n]
        x=o.n.get(nz(n))
        if x is None:
            c=[y for y in o.j if h is None or y[2]==h]; w=set(nz(n).split()); q=[y for y in c if w&{t for t in nz(y[1]).split() if len(t)>2}]
            if len(q)==1: x=q[0]
            else:
                q=sorted(((difflib.SequenceMatcher(None,nz(n),nz(y[1])).ratio(),i) for i,y in enumerate(q or c)),reverse=True); x=(q and q[0][0]>=.7 and (len(q)<2 or q[0][0]-q[1][0]>.08)) and [y for y in (([z for z in c if w&{t for t in nz(z[1]).split() if len(t)>2}]) or c)][q[0][1]] or None
        o.e[n]=x; return x
def zona(r,i):   # dónde: la línea pareja «X wins a free kick in the …» habla del que RECIBE; su campo de ataque es el campo propio del que hace la falta
    for k in (i+1,i-1,i+2,i-2):
        if 0<=k<len(r) and r[k][0]==r[i][0]:
            t=r[k][4]
            if 'wins a free kick' in t: return 1 if 'defensive half' in t else 2 if 'attacking half' in t else 3
            if 'penalty area' in t: return 4
    return 0
for fn in sorted(glob.glob(D+'/rel/*.gz')):
    for l in gzip.open(fn,'rt'):
        d=json.loads(l); r=d.get('r'); j=d.get('j') or []
        if not r or len(j)<22: continue
        if sum('Foul by' in x[4] for x in r)<8: st['sin']+=1; continue
        st['part']+=1; id_=Nom(j)
        X={x[0]:x for x in j}; en={x[0]:((1,0.) if x[3]==1 else None) for x in j}; sale={}; ev=[]; per=1; ha={v[1]:k for k,v in d['eq'].items()}
        for iq,q in enumerate(r):
            t=q[4]; s=q[0] or 0.
            if t.startswith('Second Half begins'): per=2
            if t.startswith(('First Half Extra','Second Half Extra')): break   # solo 90 minutos
            tt=s if per==1 else max(s,2700.)
            m=RF.match(t)
            if m: st['faltas']+=1; x=id_.get(m[1],ha.get(m[2])); st['sinnom']+=x is None; ev.append((tt,per,'f',x[0] if x else None,ha.get(m[2]),zona(r,iq))); continue
            if t.startswith('Goal!'):
                m=re.search(r'^Goal!\s+(.+?) (\d+), (.+?) (\d+)\.',t)
                if m and m[1] in ha: g={ha[m[1]]:int(m[2]),ha.get(m[3],'?'):int(m[4])}; ev.append((tt,per,'g',None,None,g))
            elif t.startswith('Own Goal'):
                m=re.search(r'\.\s+(.+?) (\d+), (.+?) (\d+)\.',t)
                if m and m[1] in ha: ev.append((tt,per,'g',None,None,{ha[m[1]]:int(m[2]),ha.get(m[3],'?'):int(m[4])}))
        for k in d['k']:
            if k[1] not in(1,2) or not k[5]: continue
            tt=k[2] if k[1]==1 else max(k[2] or 0.,2700.); a=k[5][0]
            if 'card' in k[0] and a in X: st['tar']+=1; ev.append((tt,k[1],'r' if 'red' in k[0] else 'y',a,X[a][2],None))
            if 'ubst' in k[0]:
                st['cam']+=1; b=k[5][1] if len(k[5])>1 else None
                if a in X and b in X and X[a][3]==1 and X[b][3]==0: a,b=b,a
                if a in X and X[a][3]==0: en[a]=(k[1],tt)
                if b in X: sale[b]=(k[1],tt)
        ev.sort(key=lambda e:(e[1],e[0])); tar={}; 
        for i,e in enumerate(ev):
            if e[2] in 'yr' and e[3] not in tar and (e[1],e[0])<=sale.get(e[3],(9,0)): tar[e[3]]=(e[0],e[1],e[5])
        F={}
        for e in ev:
            if e[2]=='f' and e[3]: F.setdefault(e[3],[]).append((e[0],e[1],e[5]))
        G=[(e[1],e[0],e[5].get('home',0),e[5].get('away',0)) for e in ev if e[2]=='g']; C=[(v[1],v[0],X[a][2]) for a,v in tar.items()]
        def estado(a,p,s):   # todo lo sabido en el instante (p,s)
            h=X[a][2]; k=[(q,z) for z,q,_ in F.get(a,[]) if (q,z)<=(p,s)]; g=[x for x in G if (x[0],x[1])<=(p,s)]; gh,ga=(g[-1][2],g[-1][3]) if g else (0,0); df=(gh-ga)*(1 if h=='home' else -1)
            return len(k),sum(1 for q,z in k if s-z<=600 and q==p),df,sum(1 for q,z,w in C if (q,z)<=(p,s) and w==h),sum(1 for q,z,w in C if (q,z)<=(p,s) and w!=h),(s-(en.get(a) or (1,0.))[1])/60
        for a,fs in F.items():
            tc=tar.get(a)
            for i,(s,p,nm) in enumerate(fs):
                if tc and (tc[1],tc[0])<(p,s): break
                nx=fs[i+1] if i+1<len(fs) else None; esta=bool(tc and tc[1]==p and tc[0]-s<=150 and not(nx and (nx[1],nx[0])<=(tc[1],tc[0]) and nx[0]>s))
                if esta: lap.append(tc[0]-s)
                sl=sale.get(a); luego=bool(tc and not esta); e=estado(a,p,s); Fa.append((d['ev'],d['l'],d['f'],a,X[a][2],X[a][3],s/60,p,i+1,int(esta),int(luego),(sl[1] if sl else 1e9)/60,(tc[0]/60 if luego else np.nan),(fs[i-1][0]/60 if i else np.nan))+e+(nm,))
                if esta: break
        off=zlib.crc32(d['ev'].encode())%10
        for m in range(off or 10,90,10):
            s=m*60.; p=1 if m<=45 else 2
            for a,x in X.items():
                if en.get(a) is None or en[a]>(p,s): continue
                if sale.get(a,(9,0))<=(p,s): continue
                tc=tar.get(a)
                if tc and (tc[1],tc[0])<=(p,s): continue
                Fo.append((d['ev'],d['l'],d['f'],a,x[2],x[3],m,p,int(bool(tc)),(tc[0]/60 if tc else np.nan))+estado(a,p,s))
Fa=pd.DataFrame(Fa,columns='ev l f a ha tit m p k esta luego sale mt ant kk k10 dif tm tr jug zona'.split()); Fo=pd.DataFrame(Fo,columns='ev l f a ha tit m p y mt k k10 dif tm tr jug'.split())
for d in (Fa,Fo):
    for c in d.columns:
        if d[c].dtype==np.int64: d[c]=d[c].astype('int16')
        if d[c].dtype==np.float64: d[c]=d[c].astype('float32')
Fa.to_pickle(D+'/Fa.pkl'); Fo.to_pickle(D+'/Fo.pkl'); print(st); print('faltas de jugador sin tarjeta',len(Fa),'fotos',len(Fo)); print('segundos falta→tarjeta',pd.Series(lap).describe().round(0).to_dict(),pd.Series(lap).quantile([.5,.9,.95,.99]).tolist()); print(Fa.groupby(Fa.l).agg(p=('ev','nunique'),esta=('esta','mean'),luego=('luego','mean')))
