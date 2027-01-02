"""Extremos (lista cerrada del protocolo), línea entera del calor y cuota a la que la normal alcanza a la segura."""
from escalones import *
A_=A; UR=A['uni_rango']; 
def rng(x,a=5,b=95): x=pd.Series(x).dropna(); return np.percentile(x,[a,b,100-b if False else 1,99])
def fila(m,g,tit):
    k0,qm=ES[m][0]; 
    if len(g)==0: print(f'   {tit}: n 0'); return
    u=pago(g,m,k0,qm)[0]; v=pago(g,m,0,estimada(g,m,0)[0])[0]; ep=[]; neg=0
    for a,b in EP[m]:
        s=g.y.between(a,b).values; n=s.sum()
        if n: ep.append(f"{a if a==b else f'{a}-{b}'}: n {n} {100*u[s].mean():+.0f}/{100*v[s].mean():+.0f}"); neg+=(n>=20 and u[s].mean()<0 and v[s].mean()<0)
    q=len(g)>=60 and u.mean()<.01 and v.mean()<.01 and neg>=2; print(f"   {tit}: n {len(g)} · segura a la mín {100*u.mean():+.1f} % · normal a su cuota {100*v.mean():+.1f} % z {zdia(v,g.dia) if len(g)>2 else 0:+.2f} · [{' | '.join(ep)}] → {'SE QUITA' if q else 'se queda'}{'' if len(g)>=60 else ' (n < 60)'}")
VAR=dict(viento=[('viento','s','senal'),('total','lin','dos',A['viento'].lin[A['viento'].y<=2020]),('hándicap','hand','alto',A['viento'].hand[A['viento'].y<=2020])],
 calor=[('temperatura rara °F','tr','senal'),('línea','lin','dos',A['calor'].lin[A['calor'].y<=2019]),('viento raro mph (2021-26)','vr','dos',A['calor'].vr)],
 raro=[('grados bajo lo normal °C','s','senal'),('línea','lin','dos',A['uni'].lin)],contra=[('mph en contra','s','senal'),('línea','lin','dos',A['uni'].lin)],suma=[('suma','s','senal'),('línea','lin','dos',A['uni'].lin)],
 primavera=[('línea − centro (rango universitario)','dl','dos',UR.op-12.8),('temperatura rara °C (rango universitario)','tr','dos',UR.tr2),('viento raro mph (rango universitario)','vr','dos',UR.vr)],
 cero=[('hándicap','hand','senal'),('total','lin','bajo',A['cero'].lin),('puntos del débil','deb','senalbajo')])
for m,L in VAR.items():
    g=T[T.m==m]; print(f'\n{m}')
    for t,c,modo,*ref in L:
        x=g[c]
        if modo.startswith('senal'):
            p=g[g.y.between(*EP[m][0])][c]; q=np.percentile(p.dropna(),20 if 'bajo' in modo else 80); s=(x<=q) if 'bajo' in modo else (x>=q); print(f'  {t}: corte {q:.1f} (percentil {20 if "bajo" in modo else 80} de las apuestas de la 1.ª época; máximo de todas {x.max():.1f}, mínimo {x.min():.1f})'); fila(m,g[s],'extremo'); fila(m,g[~s&x.notna()],'el resto')
        else:
            r=np.percentile(ref[0].dropna(),[1,5,95,99]); print(f'  {t}: rango de ajuste 5-95 = {r[1]:.1f} a {r[2]:.1f} (1-99: {r[0]:.1f} a {r[3]:.1f})')
            if modo!='alto': fila(m,g[x<r[1]],'por debajo'); 
            if modo!='bajo': fila(m,g[x>r[2]],'por encima')
            f=g[(x<r[0])|(x>r[3])]; print(f'     fuera de 1-99: {len(f)}'); fila(m,g[x.between(r[1],r[2])],'dentro')
print('\n== PRIMAVERA: líneas de MLB, centro 9,86; viento recortado a ±20 mph:',int((T[T.m=="primavera"].vr.abs()>20).sum()),'apuestas')
print('\n== CALOR: línea entera frente a media (la del motor: con total 9 pide Más de 6,5/7,5/8,5)')
g=T[T.m=='calor'].sort_values('dia')
for nom,h in(('media',g[g.lin%1!=0]),('entera',g[g.lin%1==0])):
    for a,b in EP['calor']+[(0,9999)]:
        w=h[h.y.between(a,b)]; print(f'  {nom} {a}-{b} n {len(w)}: '+' | '.join(f"-{k}: ac {100*(z>0).mean():.0f} % est {q.mean():.2f} {100*pago(w,'calor',k,q)[0].mean():+.1f} % (mín {qm})" for k,qm in ES['calor'] for q in[estimada(w,'calor',k)[0]] for z in[pago(w,'calor',k,q)[1]]))
print('  Si con total entero se redondeara hacia arriba (9 → 9,5; Más de 7,5/8,5/9,5), a la cuota mínima y a la estimada:')
h=g[g.lin%1==0].copy(); B=A['calor']; B=B[B.lin%1==0]; p0=frec((B.pts-B.lin).values)
for a,b in EP['calor']+[(0,9999)]:
    w=h[h.y.between(a,b)]; o=[]
    for k,qm in ES['calor']:
        l=w.lin+.5-k; z=w.pts>l; d=lo(frec((B.pts-(B.lin+.5-k)).values))-lo(p0); q=1/(sg(lo(1/w.q/w.mo.fillna(1.047))+d)*1.06); o.append(f"-{k}: ac {100*z.mean():.0f} % mín {100*np.where(z,qm-1,-1).mean():+.1f} % est {q.mean():.2f} {100*np.where(z,q-1,-1).mean():+.1f} % (llega en {100*(q>=qm-.005).mean():.0f} %)")
    print(f'   {a}-{b} n {len(w)}: '+' | '.join(o))
print('\n== ¿A qué cuota la línea normal gana lo mismo que la segura a su mínima?')
for m in ES:
    g=T[T.m==m]; o=[]
    for a,b in [(0,9999)]+EP[m]:
        w=g[g.y.between(a,b)]; s=pago(w,m,ES[m][0][0],ES[m][0][1])[0].mean(); z=pago(w,m,0,2)[1]; pw,pl=(z>0).mean(),(z<0).mean(); o.append(1+(s+pl)/pw)
    print(f'  {m:9s} total {o[0]:.2f} · peor época {max(o[1:]):.2f} · mínima actual de la normal {ES[m][2][1]:.2f}')
