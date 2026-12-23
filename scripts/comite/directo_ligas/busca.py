"""Goles en directo POR TIPO DE LIGA a precio de compra real (Polymarket), 23/12/2026.
Protocolo (escrito antes de mirar):
 · Estado: minuto de inicio de cada ventana de 5 min, goles totales (0-4) o marcador para «ambos marcan»; último gol hace ≥4 min.
 · Entrada: primera compra real (≥1 acción) de ese lado en los 5 min siguientes; coste = p + 0,01 + 0,05·p(1−p). Reloj: saque +3 min (1ª parte), +4 (2ª).
   Si cae un gol entre medias la apuesta CUENTA igual, al precio pagado (1.ª versión: se quitaba y salían 15 falsas aprobadas). Previa: última compra en los 30 min anteriores al inicio.
 · Una apuesta por partido y familia. Familia = mercado × lado × ventana × estado × tipo de liga × banda de precio.
 · Fechas: ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 %. Pasa: ROI > 0 y z > 1 en las dos primeras, n ≥ 60 y ≥ 30. Aprueba: CIEGO ROI > 0, z > 1,65,
   n ≥ 40 y Benjamini-Hochberg al 10 % entre las abiertas. Azar: 100 sorteos con el resultado al precio pagado.
 · OJO: estos partidos ya se usaron (sin separar por liga) el 10/12. Lo que apruebe se vuelve a examinar con partidos posteriores al 9/12.
Uso: python3 -I busca.py <dir con espn_totales y ops_poly_*> <salida.pkl>"""
import sys,gzip,json,glob,os,math,bisect
import numpy as np, pandas as pd
from multiprocessing import Pool
D=sys.argv[1]
G={}
def pon(n,s):
    for x in s.split(): G[x]=n
pon('grandes','eng.1 esp.1 ger.1 ita.1 fra.1 uefa.champions uefa.europa uefa.europa.conf fifa.world')
pon('inferiores','eng.2 eng.3 eng.4 eng.5 esp.2 ita.2 ger.2 fra.2 ned.2 bra.2 arg.2 usa.usl.1')
pon('sudamerica','arg.1 bra.1 col.1 per.1 chi.1 ecu.1 uru.1 bol.1 ven.1 par.1 conmebol.libertadores conmebol.sudamericana')
pon('europa_media','ned.1 por.1 tur.1 sco.1 den.1 nor.1 swe.1 gre.1 aut.1 bel.1 rus.1')
pon('asia_africa_oceania','ksa.1 jpn.1 chn.1 aus.1 ind.1 rsa.1 afc.champions caf.champions caf.nations')
pon('usa_mexico','usa.1 mex.1')
pon('femenino','usa.nwsl eng.w.1 uefa.wchampions')
pon('copas_selecciones','eng.fa eng.league_cup esp.copa_del_rey fra.coupe_de_france ger.dfb_pokal ita.coppa_italia uefa.europa.conf_qual uefa.nations concacaf.nations.league fifa.friendly club.friendly')
E={}
for l in gzip.open(D+'/espn_totales.jsonl.gz','rt'):
    r=json.loads(l)
    if not r.get('ok'): continue
    g=sorted((float(x[0]),x[1]) for x in r['goles'] if x and x[0] is not None)
    if len(g)!=int(r['gl'])+int(r['gv']) or r.get('periodo')!=2: continue
    E[r['id']]=(r['liga'],g)
def reloj(m): return m-.5+3 if m<46 else m+17-.5+4
def fich(f):
    out=[]
    for l in gzip.open(f,'rt'):
        e=json.loads(l); r=E.get(e['id'])
        if not r: continue
        liga,g=r; gr=G.get(liga,'otras'); T=[(reloj(m),m,s) for m,s in g]
        for mk in e['mercados']:
            c,L=mk['clase'],mk['linea']
            if c=='ht': y=sum(m<46 for m,_ in g)>L
            elif c=='ft': y=len(g)>L
            elif c=='btts': y=len({s for _,s in g})==2
            else: continue
            for lado in 'ou':
                O=[(x[0],x[2]) for x in mk['ops'] if x[1]==lado and x[3]>=1 and .02<x[2]<.98]
                if not O: continue
                gana=y if lado=='o' else not y; ts=[x[0] for x in O]
                k=bisect.bisect_right(ts,0)-1
                if k>=0 and ts[k]>-30: out.append((e['id'],e['inicio'],gr,liga,f'{c}{L}',lado,-1,'previa',O[k][1],gana))
                for m0 in range(6,88,5):
                    if c=='ht' and m0>40: break
                    if 41<=m0<=45: continue
                    pas=[(m,s) for m,s in g if m<=m0]
                    if pas and pas[-1][0]>m0-4: continue
                    n=len(pas)
                    if c=='btts':
                        q={s for _,s in pas}
                        if len(q)==2: continue
                        est=str(n)+('-0' if n else '')
                    else:
                        if n>L: continue
                        est=str(n)
                    t0=reloj(m0); k=bisect.bisect_left(ts,t0)
                    if k>=len(ts) or ts[k]>t0+5: continue
                    sig=next((t for t,m,_ in T if m>m0),1e9)
                    if sig<=ts[k] and os.environ.get('QUITA_GOL')=='1': continue   # DESACTIVADO: borraba derrotas del «Menos» (el reloj tiene ±3 min de error)
                    out.append((e['id'],e['inicio'],gr,liga,f'{c}{L}',lado,m0,est,O[k][1],gana))
    return out
if __name__=='__main__':
    with Pool(4) as p: R=[x for v in p.imap(fich,sorted(glob.glob(D+'/ops_poly_*'))) for x in v]
    d=pd.DataFrame(R,columns='id ini grupo liga merc lado min est p y'.split()).drop_duplicates(['id','merc','lado','min','est']); d.to_pickle(sys.argv[2])
    ev=d.groupby('id').ini.first().sort_values(); c1,c2=ev.iloc[int(len(ev)*.5)],ev.iloc[int(len(ev)*.75)]
    print('partidos',len(ev),'apuestas posibles',len(d),'cortes',pd.to_datetime([c1,c2,ev.iloc[-1]],unit='s').strftime('%Y-%m-%d').tolist())
    d['f']=np.where(d.ini<c1,0,np.where(d.ini<c2,1,2)); d['c']=d.p+.01+.05*d.p*(1-d.p); d['y']=d.y.astype(float)
    a=[d.assign(grupo='TODAS'),d]; d=pd.concat(a,ignore_index=True)
    b=[d.assign(b='todas'),d[d.p>=.6].assign(b='favorito'),d[d.p<.45].assign(b='alta')]; d=pd.concat(b,ignore_index=True)
    d['k'],K=pd.factorize(d.merc+'|'+d.lado+'|'+d['min'].astype(str)+'|'+d.est+'|'+d.grupo+'|'+d.b); nk=len(K); idx=(d.k*3+d.f).values; ic=1/d.c.values
    uid,_=pd.factorize(d.id+d.merc)
    def est(y):
        g=y*ic-1; n=np.bincount(idx,minlength=nk*3); s=np.bincount(idx,g,nk*3); s2=np.bincount(idx,g*g,nk*3)
        with np.errstate(all='ignore'): m=s/n; z=m/np.sqrt((s2/n-m*m)/n)
        return n.reshape(-1,3),m.reshape(-1,3),z.reshape(-1,3)
    def cuenta(n,m,z):
        pas=(n[:,0]>=60)&(n[:,1]>=30)&(z[:,0]>1)&(z[:,1]>1); ap=pas&(n[:,2]>=40)&(z[:,2]>1.65); return pas,ap
    n,m,z=est(d.y.values); ev_=(n[:,0]>=60)&(n[:,1]>=30); pas,ap=cuenta(n,m,z); rng=np.random.default_rng(3); azar=[]
    pu=d.groupby(uid).p.first().values
    for _ in range(100):
        u=rng.random(uid.max()+1)[uid]; lad=(d.lado.values=='o'); yy=np.where(lad,u<d.p.values,1-u<d.p.values).astype(float); q=cuenta(*est(yy)); azar.append((q[0].sum(),q[1].sum()))
    azar=np.array(azar); print('familias',nk,'evaluables',ev_.sum(),'PASAN',pas.sum(),f'(azar {azar[:,0].mean():.0f}, p95 {np.quantile(azar[:,0],.95):.0f})','APRUEBAN',ap.sum(),f'(azar {azar[:,1].mean():.1f}, p95 {np.quantile(azar[:,1],.95):.0f})')
    from math import erfc
    pv=np.array([.5*erfc(x/2**.5) for x in z[:,2]]); io=np.where(pas)[0]; io=io[np.argsort(pv[io])]; bh=0
    for j,i in enumerate(io,1):
        if pv[i]<=.10*j/len(io): bh=j
    print('tras corregir (BH 10 %)',bh)
    for i in io[:45]: print(f'{K[i]:52} '+' | '.join(f'n {n[i,j]:4} {100*m[i,j]:+6.1f}% z {z[i,j]:+.2f}' for j in range(3)),'APRUEBA' if ap[i] else '')
    T=pd.DataFrame(dict(k=K,n=n.sum(1))); T['roi']=np.nansum(n*np.nan_to_num(m),1)/T.n
    print('\nPor tipo de liga (todo junto, ROI medio)'); x=d[d.b=='todas']; x=x.assign(g=x.y/x.c-1); print(x.groupby(['grupo','lado']).g.agg(['size','mean']).round(3).unstack().to_string())
    json.dump([K[i] for i in np.where(ap)[0]],open(sys.argv[2]+'.json','w'))
