# Filones de fútbol en directo: % real frente a lo que espera la casa (Poisson con cuotas prepartido 1X2 y Más/Menos 2.5).
# Datos: football-data.co.uk (22 ligas, 3 temporadas) descargados con scripts/backtest-goles/descargar_datos.sh en /tmp/claude-0/fd.
import csv, glob, math, os, collections
rows=[]
for f in glob.glob('/tmp/claude-0/fd/*_*.csv'):
    if os.path.basename(f).startswith('new_'): continue
    for r in csv.DictReader(open(f,encoding='utf-8-sig',errors='replace')):
        try:
            fh,fa,hh,ha=int(r['FTHG']),int(r['FTAG']),int(r['HTHG']),int(r['HTAG'])
        except: continue
        def n(k):
            try: v=float(r.get(k) or ''); return v if v>1 else None
            except: return None
        o,u=n('Avg>2.5') or n('B365>2.5'), n('Avg<2.5') or n('B365<2.5')
        H,D,A=n('AvgH') or n('B365H'), n('AvgD') or n('B365D'), n('AvgA') or n('B365A')
        if not (o and u and H and D and A): continue
        p=(1/o)/(1/o+1/u); lo,hi=0.2,7
        for _ in range(50):
            m=(lo+hi)/2; q=1-math.exp(-m)*(1+m+m*m/2)
            if q<p: lo=m
            else: hi=m
        lam=(lo+hi)/2
        s=1/H+1/D+1/A; pH,pA=(1/H)/s,(1/A)/s
        rows.append(dict(fh=fh,fa=fa,hh=hh,ha=ha,lam=lam,pH=pH,pA=pA))
print('partidos',len(rows))
def rep(name, sub, hit, implied):
    if len(sub)<150: print(name,'muestra pequeña',len(sub)); return
    e=sum(1 for x in sub if hit(x))/len(sub); m=sum(implied(x) for x in sub)/len(sub)
    print(f"{name}: real {e*100:.1f}% | casa espera ~{m*100:.1f}% | cuota justa casa ~{1/(m*1.06):.2f} | n={len(sub)}")
k2=0.55
for lmin in (2.5,3.0,3.3):
    sub=[x for x in rows if x['hh']+x['ha']==0 and x['lam']>=lmin]
    rep(f'A) 0-0 descanso, gol 2a parte (lam>={lmin})', sub, lambda x:x['fh']+x['fa']>0, lambda x:1-math.exp(-k2*x['lam']))
sub=[x for x in rows if x['hh']+x['ha']==1]
rep('B) 1 gol al descanso -> otro gol (mas de 1.5)', sub, lambda x:x['fh']+x['fa']>=2, lambda x:1-math.exp(-k2*x['lam']))
sub=[x for x in rows if x['hh']+x['ha']==1 and x['lam']>=3]
rep('B2) idem lam>=3', sub, lambda x:x['fh']+x['fa']>=2, lambda x:1-math.exp(-k2*x['lam']))
sub=[x for x in rows if x['hh']+x['ha']==2]
rep('C) 2 goles al descanso -> mas de 2.5', sub, lambda x:x['fh']+x['fa']>=3, lambda x:1-math.exp(-k2*x['lam']))
# favorito fuerte
fav=lambda x: ('H' if x['pH']>=0.65 else ('A' if x['pA']>=0.65 else None))
def favgoals(x,half):
    f=fav(x)
    if f=='H': return (x['fh']-x['hh']) if half==2 else x['hh']
    return (x['fa']-x['ha']) if half==2 else x['ha']
sub=[x for x in rows if fav(x) and ((fav(x)=='H' and x['hh']<=x['ha']) or (fav(x)=='A' and x['ha']<=x['hh']))]
rep('D) Favorito (>=65%) no gana al descanso -> marca en 2a parte', sub, lambda x:favgoals(x,2)>0, lambda x:1-math.exp(-k2*x['lam']*0.6))
def favres(x):
    f=fav(x); return (x['fh']-x['fa']) if f=='H' else (x['fa']-x['fh'])
def favht(x):
    f=fav(x); return (x['hh']-x['ha']) if f=='H' else (x['ha']-x['hh'])
sub=[x for x in rows if fav(x) and favht(x)>=1]
rep('E) Favorito gana al descanso -> no pierde (doble oportunidad)', sub, lambda x:favres(x)>=0, lambda x:0.93)
rep('E2) Favorito gana al descanso -> gana', sub, lambda x:favres(x)>0, lambda x:0.85)
sub=[x for x in rows if fav(x) and favht(x)==0 and x['hh']+x['ha']==0]
rep('F) Favorito 0-0 al descanso -> favorito no pierde', sub, lambda x:favres(x)>=0, lambda x:0.80)
sub=[x for x in rows]
rep('G) Mas de 0.5 goles en el partido (prepartido)', sub, lambda x:x['fh']+x['fa']>0, lambda x:1-math.exp(-x['lam']))
sub=[x for x in rows if x['lam']>=3.2]
rep('G2) Mas de 1.5 goles, partidos lam>=3.2 (prepartido)', sub, lambda x:x['fh']+x['fa']>=2, lambda x:1-math.exp(-x['lam'])*(1+x['lam']))
sub=[x for x in rows if x['hh']+x['ha']>=1]
rep('H) Ya hay gol en 1a parte -> gol en 2a parte', sub, lambda x:(x['fh']+x['fa']-x['hh']-x['ha'])>0, lambda x:1-math.exp(-k2*x['lam']))
print('--- con reparto real de goles por equipo ---')
def pois(l,k): return math.exp(-l)*l**k/math.factorial(k)
def split(x):
    # lambda local/visitante tal que P(local gana) = pH (Poisson independiente)
    lo,hi=0.02,0.98
    for _ in range(40):
        s=(lo+hi)/2; lh,la=x['lam']*s,x['lam']*(1-s)
        ph=sum(pois(lh,i)*pois(la,j) for i in range(12) for j in range(12) if i>j)
        if ph<x['pH']: lo=s
        else: hi=s
    s=(lo+hi)/2; return x['lam']*s, x['lam']*(1-s)
def p_final(lf,ld,diff_ht,cond):
    # 2a parte: goles favorito y rival Poisson(0.55*l); cond(diff_final)
    a,b=0.55*lf,0.55*ld
    return sum(pois(a,i)*pois(b,j) for i in range(12) for j in range(12) if cond(diff_ht+i-j))
out=collections.defaultdict(lambda:[0,0,0.0])
for x in rows:
    f=fav(x)
    if not f: continue
    lh,la=split(x); lf,ld=(lh,la) if f=='H' else (la,lh)
    ht=favht(x); fr=favres(x); f2=favgoals(x,2)
    if ht<=0:
        o=out['D) Favorito no gana al descanso -> marca en 2a parte']; o[0]+=1; o[1]+= f2>0; o[2]+=1-math.exp(-0.55*lf)
    if ht==0 and x['hh']+x['ha']==0:
        o=out['F) Favorito 0-0 al descanso -> no pierde']; o[0]+=1; o[1]+= fr>=0; o[2]+=p_final(lf,ld,0,lambda d:d>=0)
        o=out['F2) Favorito 0-0 al descanso -> gana']; o[0]+=1; o[1]+= fr>0; o[2]+=p_final(lf,ld,0,lambda d:d>0)
        o=out['F3) Favorito 0-0 al descanso -> marca en 2a parte']; o[0]+=1; o[1]+= f2>0; o[2]+=1-math.exp(-0.55*lf)
    if ht>=1:
        o=out['E2) Favorito gana al descanso -> gana']; o[0]+=1; o[1]+= fr>0; o[2]+=p_final(lf,ld,ht,lambda d:d>0)
        o=out['E) Favorito gana al descanso -> no pierde']; o[0]+=1; o[1]+= fr>=0; o[2]+=p_final(lf,ld,ht,lambda d:d>=0)
    if ht==1:
        o=out['E3) Favorito gana 1-0 (o por 1) al descanso -> gana']; o[0]+=1; o[1]+= fr>0; o[2]+=p_final(lf,ld,1,lambda d:d>0)
    if ht==-1:
        o=out['I) Favorito pierde por 1 al descanso -> no pierde (empata o gana)']; o[0]+=1; o[1]+= fr>=0; o[2]+=p_final(lf,ld,-1,lambda d:d>=0)
for k,(n,h,m) in sorted(out.items()):
    print(f"{k}: real {100*h/n:.1f}% | casa ~{100*m/n:.1f}% | cuota casa ~{n/(m*1.06):.2f} | justa real {n/h:.2f} | n={n}")
