"""Examen en papel de la 3.ª regla (pago anticipado sin cubrir), con partidos nuevos desde el 24/12/2026. Fijado antes de tener ninguno (23/12/2026).
 Vara principal: EV al cierre = cuota cogida · (justa del cierre, BFEC* de football-data, + promo prevista) − 1. APRUEBA con n ≥ 150, media ≥ +1 % y z > 1,65 (agrupada por día).
 Freno: si la ganancia real va por debajo de lo esperado con z < −2, o la oferta salta menos de la mitad de lo previsto con n ≥ 400, no aprueba.
 Con «cand4» de segundo argumento, el mismo examen para las 15 ligas de fuera (ligas_mundo.py), por separado.
 Uso: python3 examen_sin_cubrir.py <carpeta con partidos.json y resultados.json (rama pago-anticipado-registro)> [cand3|cand4]"""
import sys,json,io,urllib.request,numpy as np,pandas as pd
d=sys.argv[1]; CAMPO=sys.argv[2] if len(sys.argv)>2 else 'cand3'; P=json.load(open(d+'/partidos.json')); R=json.load(open(d+'/resultados.json')); rows=[]
for k,p in P.items():
    for l,c in (p.get(CAMPO) or {}).items():
        r=R.get(k) or {}; m=r.get('marcador'); fin=r.get('estado')=='final'; g=fin and (m[0]>m[1] if l=='H' else m[1]>m[0]); u=fin and r['dos_arriba'].get(l) is not None
        rows.append(dict(div=c['div'],dia=c['fecha'],local=c['local'],vis=c['visitante'],l=l,O=c['b365'],ev=c['ev3'],promo=c['p_promo'],fin=fin,pn=(c['b365']-1 if g or u else -1) if fin else np.nan,salta=float(u and not g) if fin else np.nan))
if not rows: print(f'Todavía no hay apuestas apuntadas ({CAMPO}).'); sys.exit()
T=pd.DataFrame(rows); F=[]
def temporada(x): y,m=int(x[2:4]),int(x[5:7]); y=y if m>=7 else y-1; return f'{y:02d}{y+1:02d}'
for s,v in {(temporada(a) if CAMPO=='cand3' else 'new',b) for a,b in zip(T.dia,T['div'])}:
    try: F.append(pd.read_csv(io.BytesIO(urllib.request.urlopen(f'https://www.football-data.co.uk/'+(f'mmz4281/{s}' if s!='new' else 'new')+f'/{v}.csv',timeout=60).read()),encoding='utf-8-sig',encoding_errors='replace',on_bad_lines='skip',usecols=lambda c:c in('Div','Date','HomeTeam','AwayTeam','Home','Away','BFECH','BFECD','BFECA')).rename(columns=dict(Home='HomeTeam',Away='AwayTeam')).assign(**({'Div':v} if s=='new' else {})))
    except Exception as e: print('sin fichero',s,v,e)
F=pd.concat(F,ignore_index=True); F['dia']=pd.to_datetime(F.Date,dayfirst=True).dt.strftime('%Y-%m-%d'); F=F.drop_duplicates(['Div','dia','HomeTeam','AwayTeam']).set_index(['Div','dia','HomeTeam','AwayTeam'])
def justa(r):
    k=(r['div'],r.dia,r.local,r.vis)
    if k not in F.index: return np.nan
    f=F.loc[k]; q=np.array([1/float(f.get(c,np.nan)) for c in('BFEC'+r.l,'BFECD','BFEC'+('A' if r.l=='H' else 'H'))])
    if not(.995<=q.sum()<=1.03): return np.nan
    lo,hi=.5,2.
    for _ in range(45): m=(lo+hi)/2; lo,hi=(m,hi) if (q**m).sum()>1 else (lo,m)
    return q[0]**lo
T['pc']=T.apply(justa,axis=1); T['evc']=T.O*(T.pc+T.promo)-1; c=T.dropna(subset=['evc']); w=T[T.fin]
print(f'{len(T)} apuntadas · {len(c)} con cierre · {len(w)} terminadas · EV al cogerlas {100*T.ev.mean():+.2f}%')
if len(c)>=30:
    g=c.groupby('dia').evc; e=c.evc.mean(); u=(c.evc-e).groupby(c.dia).sum(); z=e/(np.sqrt((u**2).sum())/len(c)); real=w.pn.mean() if len(w) else np.nan; zr=(w.pn-w.ev).mean()/w.pn.std()*len(w)**.5 if len(w)>30 else 0
    ok=len(c)>=150 and e>=.01 and z>1.65 and zr>-2 and not(len(w)>=400 and w.salta.mean()<.5*w.promo.mean())
    print(f'EV al cierre {100*e:+.2f}% (z {z:+.2f}) · real {100*real:+.2f}% (frente a lo esperado z {zr:+.2f}) · salta {100*w.salta.mean():.2f}% (previsto {100*w.promo.mean():.2f}%) → {"APRUEBA" if ok else "NO aprueba todavía"}')
