# ¿La línea en directo de Kalshi ya cuenta al árbitro? 32 partidos en papel (rama ncaab-arbitros-papel)
import sys,os,json; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from base import *
F=S+'rama/'; res={}
for l in open(F+'liquidados.jsonl'): x=json.loads(l); res[x['id']]=x['total']
A=[]
for l in open(F+'picks.jsonl'):
    p=json.loads(l); pre=(p.get('linea_pre') or {}).get('total'); q=sorted({(m['linea'],m['no_ask'],m['yes_ask']) for m in p.get('mercados',[]) if m.get('f')=='kalshi' and m.get('linea') and 0<(m.get('no_ask') or 0)<1 and 0<(m.get('yes_ask') or 0)<1})
    if len(q)<4 or not pre: continue
    x=np.array([t[0] for t in q]); no=np.maximum.accumulate([t[1] for t in q]); ya=np.minimum.accumulate([t[2] for t in q]); mid=(no+1-ya)/2
    if not mid.min()<.5<mid.max(): continue
    j=np.interp(.5,mid,x); s=sum(p['marcador']); mi=p['min'] or 0; rit=pre+s-pre*mi/40
    c={k:np.interp(j+k,x,no,left=np.nan,right=np.nan) for k in(-2,0,2,4,6)}; hq=np.interp(j,x,no)+np.interp(j,x,ya)-1; m4=np.interp(j+4,x,mid); m2=np.interp(j+2,x,mid)
    A.append(dict(id=p['id'],min=mi,pre=pre,s=s,justa=j,ritmo=rit,dp=j-pre,dr=j-rit,hq=hq,m2=m2,m4=m4,tot=res.get(p['id']),**{f'c{k}':v+.07*v*(1-v) for k,v in c.items()},f1=min(p['pc_fta'],p['pc_fou'])))
A=pd.DataFrame(A); print(A.round(2).drop(columns=['c-2','c6']).to_string())
t=lambda v:f'{v.mean():+.2f} ± {v.std()/len(v.dropna())**.5:.2f}'
print('n',len(A),'| justa − previa',t(A.dp),'| justa − ritmo (previa + marcador fuera de ritmo)',t(A.dr),'| mediana',A.dr.median().round(2),'| horquilla',A.hq.mean().round(3))
B=A[A.dr.abs()<6]; print('sin rarezas n',len(B),t(B.dr),'| pendiente (justa−previa) sobre (marcador−ritmo)',np.polyfit(B.ritmo-B.pre,B.dp,1).round(2))
for k in(0,2,4,6): c=A[f'c{k}']; l=A.justa+k; g=(A.tot<l)&A.tot.notna(); print(f'+{k}: coste medio con comisión {c.mean():.3f} = cuota {1/c.mean():.2f} (rango {1/c.max():.2f}-{1/c.min():.2f}) | jugados {A.tot.notna().sum()} ganan {g.sum()} | ganancia {100*np.where(g,1/c-1,-1)[A.tot.notna()].mean():+.1f}%')
print('final − previa',t(A.tot-A.pre),'| final − justa en directo',t(A.tot-A.justa)); A.to_pickle(S+'vivo.pkl')
