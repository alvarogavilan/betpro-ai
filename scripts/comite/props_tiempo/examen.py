"""Examen MLB 1-9. Uso: examen.py <dir ag_datos> [variantes que se abren al ciego, p. ej. 1,4]"""
import sys,json,gzip,numpy as np,pandas as pd
D=sys.argv[1]; O=D+'/ola3_props_tiempo/'; AB=set((sys.argv[2] if len(sys.argv)>2 else '').split(',')); rng=np.random.default_rng(7)
p=pd.read_pickle(O+'b_mlb.pkl'); I=pd.read_pickle(O+'idx.pkl').drop_duplicates('pk')
k=pd.DataFrame([json.loads(l) for l in gzip.open(D+'/verano/mlb-fisico-datos/kalshi_mlb.jsonl.gz','rt')]); k=k[(k.serie=='KXMLBRFI')&(k.ask>0)&(k.bid>0)&(k.ask<1)&(k.ask-k.bid<=.10)&(k.vol_pre.fillna(0)>=20)&(k.vela<=k.ko)]
f=lambda c:1/(c+.07*c*(1-c)); k=k.assign(v='9 RFI',lo=.5,oo=f(k.ask),ou=f(1-k.bid),y=(k.res=='yes')*1.,q='')[['v','pk','lo','oo','ou','y','q']].drop_duplicates('pk').merge(I[['pk','temp','fecha','venue','I','dt']],on='pk')
k['fase']=np.where(k.fecha<'2026-06-01','ENTRENO',np.where(k.fecha<'2026-08-01','ELEGIR','CIEGO')); p=pd.concat([p,k],ignore_index=True)
def lado(v,I,t):
    s=np.where(I>=29.7,1,np.where(I<=-29.7,-1,0))
    if v[0]=='7': return -s
    if v[0]=='8': return np.where(t>=14.1,-1,np.where(t<=-14.1,1,0))
    return np.maximum(s,0) if v[0]=='5' else s
def gan(d,s): z=(d.y-d.lo)*s; return np.where(s==0,np.nan,np.where(z>0,np.where(s>0,d.oo,d.ou)-1,np.where(z<0,-1.,0.)))
def tx(u,dia):
    w=~np.isnan(u); u=u[w]; g=np.asarray(dia)[w]
    if len(u)<8: return f'n {len(u)}'
    m=u.mean(); x=pd.Series(u-m).groupby(g).sum(); return f'n {len(u):5d} ({len(x):3d} días) ac {100*(u>0).mean():4.1f}% ROI {100*m:+6.1f}% z {m*len(u)/np.sqrt((x**2).sum()):+5.2f}'
for v,d in p.groupby('v'):
    abre=v[0] in AB; print(f'\n## {v}')
    for fa in('ENTRENO','ELEGIR','CIEGO'):
        z=d[d.fase==fa]; s=lado(v,z.I.values,z.dt.values)
        if fa=='CIEGO' and not abre: print(f'  CIEGO cerrado: {int((s!=0).sum())} apuestas, {z.fecha[s!=0].nunique()} días'); continue
        print(f'  {fa:8s}',tx(gan(z,s),z.fecha)); print('     sube:',tx(np.where(s>0,gan(z,s),np.nan),z.fecha),'| baja:',tx(np.where(s<0,gan(z,s),np.nan),z.fecha))
        c=s==0; u=np.ones(len(z),int); print('     normales Más:',tx(np.where(c,gan(z,u),np.nan),z.fecha),'| Menos:',tx(np.where(c,gan(z,-u),np.nan),z.fecha) if z.ou.notna().mean()>.5 else '')
        q=(z.y>z.lo)*1.-(1/z.oo)/(1/z.oo+1/z.ou.fillna(1e9)); j=1/z.oo-1/z.ou
        print(f'     línea alto/normal/bajo {z.lo[s*(-1 if v[0]=="7" else 1)>0].mean():.2f}/{z.lo[c].mean():.2f}/{z.lo[s*(-1 if v[0]=="7" else 1)<0].mean():.2f} · resultado {z.y[s*(-1 if v[0]=="7" else 1)>0].mean():.2f}/{z.y[c].mean():.2f}/{z.y[s*(-1 if v[0]=="7" else 1)<0].mean():.2f}')
        # placebo: índice del mismo día en otro campo
        G=z.drop_duplicates('pk')[['pk','fecha','I','dt']].reset_index(drop=True); ip=z.pk.map({a:i for i,a in enumerate(G.pk)}).values; re=np.nanmean(gan(z,s)) if (s!=0).any() else np.nan; P=[]
        orden=np.argsort(G.fecha.values,kind='stable'); fg=G.fecha.values[orden]
        for _ in range(500):
            o=np.lexsort((rng.random(len(G)),fg)); per=np.empty(len(G),int); per[orden]=orden[o]; ss=lado(v,G.I.values[per][ip],G.dt.values[per][ip]); P.append(np.nanmean(gan(z,ss)))
        print(f'     placebo: media {100*np.mean(P):+.1f}%, iguala o supera al real el {100*np.mean(np.array(P)>=re):.1f}%')
