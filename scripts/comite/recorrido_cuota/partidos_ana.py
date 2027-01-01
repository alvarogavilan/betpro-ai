import pandas as pd,numpy as np
D=pd.read_parquet('/home/user/ag_datos/recorrido/partidos.parquet'); D['dia']=pd.to_datetime(D.gi,unit='s').dt.strftime('%Y-%m-%d'); r=.05; D['ent']=D.e0+.01+r*D.e0*(1-D.e0); ven=lambda v:v-.01-r*v*(1-v)
q=np.sort(D.drop_duplicates('kid').gi.values); c1,c2=q[len(q)//2],q[3*len(q)//4]; D['fase']=np.where(D.gi<c1,'E',np.where(D.gi<c2,'L','C')); D['mt']=D.mt.where(D.mt.isin(['moneyline','-'])|D.mt.str.contains('spread|total',na=False),'otros'); print('apuestas',len(D),'partidos',D.kid.nunique(),'| cortes',pd.to_datetime([c1,c2],unit='s'))
S={'1.5x':'x1.5','2x':'x2','3x':'x3','5x':'x5'}
def res(d,s): # neto por euro
    if s=='final': return d.pago/d.ent-1,d.pago/d.e0-1
    if s in S: v=d[S[s]]; return pd.Series(np.where(v.notna(),ven(v.fillna(0)),d.pago)/d.ent-1,d.index),pd.Series(np.where(v.notna(),v,d.pago)/d.e0-1,d.index)
    v=d[s]; return pd.Series(np.where(v.notna(),ven(v.fillna(0)).clip(0),d.pago)/d.ent-1,d.index),pd.Series(np.where(v.notna(),v,d.pago)/d.e0-1,d.index)
def st(x,k):
    m=x.mean(); e=np.sqrt(((x-m).groupby(k).sum()**2).sum())/len(x); return m,m/e if e>0 else 0,k.nunique()
B=((.02,.04,'25-50'),(.04,.07,'14-25'),(.07,.12,'8-14'),(.12,.2,'5-8')); SA=['1.5x','2x','3x','5x','pre','min60','final']
print('\nTODOS los partidos: de cada 100 apuestas, cuántas llegan a 1,5x / 2x / 3x / 5x antes de morir, y qué queda')
for t in(-1440,-60):
    for a,b,n in B:
        d=D[(D.t0==t)&(D.e0>=a)&(D.e0<b)]; print(f'{-t//60:3d} h antes, cuota {n}: n {len(d):6d} |',' '.join(f'{k}: {100*d[v].notna().mean():.0f}' for k,v in S.items()),'| gana al final',f'{100*d.pago.mean():.1f}','| con costes',' '.join(f'{s} {100*res(d,s)[0].mean():+.0f}%' for s in SA),'| sin costes',' '.join(f'{s} {100*res(d,s)[1].mean():+.0f}%' for s in SA))
O=[]
for (dep,mt,t),g in D.groupby(['dep','mt','t0']):
    for a,b,n in B:
        d=g[(g.e0>=a)&(g.e0<b)]
        if len(d)<200: continue
        for s in SA:
            x,y=res(d,s); r0={'dep':dep,'mt':mt,'t':t,'cuota':n,'sal':s}; ok=1
            for f in 'ELC':
                k=(d.fase==f).values
                if k.sum()<50: ok=0; break
                m,z,ne=st(x[k],d.kid[k]); r0.update({f'n{f}':int(k.sum()),f'r{f}':round(100*m,1),f'z{f}':round(z,2),f'bruto{f}':round(100*y[k].mean(),1)})
            if ok: O.append(r0)
O=pd.DataFrame(O); print('\nvariantes',len(O)); P=O[(O.rE>0)&(O.zE>1)&(O.rL>0)&(O.zL>1)&(O.nE>=100)&(O.nL>=100)]; print('pasan ENTRENO y ELEGIR:',len(P)); print(P.to_string()); print('\ncon costes, ENTRENO+ELEGIR > 0 en ROI sin pedir z:',((O.rE>0)&(O.rL>0)).sum())
