"""Anexo: calor con la línea corregida, y NCAAF/Kalshi casado a mano. Uso: anexo.py"""
import io,contextlib,json,gzip,glob
import kalshi as KA
from kalshi import *
import escalones as EE
def lin2(m,L,k):
    L=np.asarray(L,float); return np.ceil(L+.5)-.5-np.where(L%1==0,0,0)-k if m=='calor' else linea(m,L,k)
# ceil(8,5+.5)-.5 = 8,5 ; ceil(9+.5)-.5 = 9,5
viejo=EE.linea; EE.linea=lin2
R=[]; g0=T[T.m=='calor'].sort_values(['dia','id']).reset_index(drop=True); print('CALOR con la línea corregida (9 → 9,5)')
for a,b in EP['calor']+[(0,9999)]:
    g=g0[g0.y.between(a,b)]
    for k,qm in ES['calor']:
        um,z=EE.pago(g,'calor',k,qm); qe,_=EE.estimada(g,'calor',k); ue,_=EE.pago(g,'calor',k,qe); R.append((a,k,um.mean(),ue.mean(),racha(um),racha(ue)))
        print(f"  {a}-{b} -{k} n {len(g)} ac {100*(z>0).mean():.1f} % | mín {qm}: {100*um.mean():+.1f} % z {zdia(um,g.dia):+.2f} racha {racha(um):.1f} | est {qe.mean():.2f}: {100*ue.mean():+.1f} % z {zdia(ue,g.dia):+.2f} racha {racha(ue):.1f} | días {verde(um,g.dia,'%Y-%m-%d'):.0f} % meses {verde(um,g.dia,'%Y-%m'):.0f} % | llega {100*(qe>=qm-.005).mean():.0f} %")
R=pd.DataFrame(R,columns=['a','k','um','ue','rm','re']); x=R[R.a>0].pivot(index='a',columns='k'); t=R[R.a==0].set_index('k')
for p,q in((2,1),(2,0),(1,0)): print(f"  {q} frente a {p}: mín {(x.um[q]>x.um[p]).sum()}/4 est {(x.ue[q]>x.ue[p]).sum()}/4 racha {100*(t.rm[q]/t.rm[p]-1):+.0f} % / {100*(t.re[q]/t.re[p]-1):+.0f} %")
# Kalshi MLB 2026 con la línea corregida
b2=pd.read_pickle(AD+'verano/mlb_b2.pkl'); b2['pk']=b2.pk.astype(str); b2=b2.drop_duplicates('pk').set_index('pk'); KX={}; dup=set()
for i in b2.index[b2.t.dt.year==2026]: q=(str(b2.t[i].tz_convert('America/New_York').date()),b2.vis[i]+b2['loc'][i]); dup|={q} if q in KX else set(); KX[q]=i
g=g0[g0.y==2026].set_index('id'); o=[]
for fn in sorted(glob.glob(AD+'verano/verano__mlb_kalshi_*.gz')):
    for l in gzip.open(fn,'rt'):
        r=json.loads(l); q=(str(pd.Timestamp(r['t'],unit='s',tz='UTC').tz_convert('America/New_York').date()),r['e'].split('-')[1][11:]); i=KX.get(q)
        if i not in g.index or q in dup: continue
        t0=b2.t[i].timestamp()
        if abs(t0-r['t'])>5400: continue
        D={m['k']:m for m in r['m']}
        for k,qm in ES['calor']:
            m=D.get(float(lin2('calor',[g.lin[i]],k)[0])); v=[x for x in(m or {}).get('v',[]) if t0-18*3600<x[0]<=t0-12*3600 and x[1] and x[2]]
            if v and 0<float(v[-1][1])<float(v[-1][2])<1 and float(v[-1][2])-float(v[-1][1])<=.0601: c=float(v[-1][2]); c+=.07*c*(1-c); w=m['y']=='yes'; o.append((i,g.dia[i],k,1/c,qm,w,(1/c-1) if w else -1.))
o=pd.DataFrame(o,columns=['id','dia','k','q','qm','w','u']); o=o[o.groupby('id').k.transform('size')==3]; print('  Kalshi 2026, 12 h antes:',' | '.join(f"-{k} n {len(z)} cuota {z.q.median():.2f} (llega {100*(z.q>=z.qm-.005).mean():.0f} %) ac {100*z.w.mean():.0f} % {100*z.u.mean():+.1f} % z {zdia(z.u,z.dia):+.2f} racha {racha(z.sort_values('dia').u.values):.1f}" for k,_ in ES['calor'] for z in[o[o.k==k]]))
EE.linea=viejo
# escalera completa a precio real o estimado: se coge el primer escalón cuyo precio llega a la mínima
print('\nESCALERA TAL COMO SE USA (primer escalón cuya cuota estimada llega a la mínima; se cobra la estimada)')
for m in ES:
    for nom,orden in(('segura primero',ES[m]),('en medio primero',[ES[m][1],ES[m][0],ES[m][2]]),('normal primero',ES[m][::-1])):
        for ln,f in((('motor',viejo),('corregida',lin2)) if m=='calor' else (('motor',viejo),)):
            EE.linea=f; g=T[T.m==m].sort_values(['dia','id']); u=np.full(len(g),np.nan)
            for k,qm in orden: q=EE.estimada(g,m,k)[0]; s=np.isnan(u)&(q>=qm-.005); u=np.where(s,EE.pago(g,m,k,q)[0],u)
            n=~np.isnan(u); print(f"  {m:9s} {ln:9s} {nom:16s}: se apuestan {n.sum()} de {len(g)} · {100*u[n].mean():+.1f} % z {zdia(u[n],g.dia[n]):+.2f} · acierta {100*(u[n]>0).mean():.0f} % · racha {racha(u[n]):.1f} · suma {u[n].sum():+.1f} importes")
EE.linea=viejo
MAN={'401868381':'26OCT03MERVMI','401867688':'26OCT03CHSTARL','401869131':'26OCT03NWSTLAM','401856706':'26OCT03MCNSLSU','401858261':'26OCT17CHSOCLEM','401856725':'26OCT17CITTXAM','401868342':'26OCT31VMICHAT','401868393':'26NOV07VMITNTC','401856749':'26NOV21WOFMISS','401856746':'26NOV21CHATALA','401856747':'26NOV21SAMAUB'}
g=T[T.m=='cero'].copy(); g['id']=g.id.astype(str); g=g.set_index('id'); print('\nNCAAF gran favorito, Kalshi a mano:')
for k0,qm in ES['cero']:
    z=[]
    for i,j in MAN.items():
        x=L[j]['x']; l=float(linea('cero',[g.lin[i]],k0)[0]); y=x[(x.k>=l)&(x.k<=l+2)]
        if len(y): y=y.iloc[0]; c=y.ask+.07*y.ask*(1-y.ask); z.append((1/c,1/c-1 if y.y else -1))
    z=np.array(z); print(f'  -{k0}: n {len(z)} cuota mediana {np.median(z[:,0]):.2f} llega a {qm}: {(z[:,0]>=qm-.005).sum()} · ganancia {100*z[:,1].mean():+.0f} %')
