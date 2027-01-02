import io,contextlib,runpy
with contextlib.redirect_stdout(io.StringIO()): g=runpy.run_path('/home/user/ag_datos/ola5/ebasket/prog/tumba.py')
globals().update({k:g[k] for k in('B','L','np','q','epoca','datetime','NY','f','sel','compra','apu','resumen')})
md=[];al=[];vol=[]
for b in B:
    r=L[b[4]]; s=b[5]; o={'a':'b','b':'a'}[s]; t=r['t']+480; x,y=q(r['v'+s],t),q(r['v'+o],t); w=b[0]+b[1]; m1=sum(x)/2; m2=sum(y)/2 if y else 1-m1; md.append((w,m1/(m1+m2))); p=min(b[2],1-y[0]) if y and y[0]>0 else b[2]; c=p+.07*p*(1-p); al.append((w-c,c,p,b[3]))
    v=r['v'+s]; k=np.searchsorted(v[:,0],t-30); vol.append(v[k,6])
W,M=np.array(md).T; print('precio medio justo %.3f gana %.3f'%(M.mean(),W.mean()))
for z in(1.0,1.04,1.06,1.08,1.1): print(f'casa con margen {100*z-100:.0f}%: cuota media {1/(M.mean()*z):.3f} rendimiento {100*(W.sum()/(M.sum()*z)-1):+.1f}%')
f('vía más barata (o NO al otro)',al); print('contratos en la vela: mediana',np.median(vol),'p10',np.percentile(vol,10),'apuestas/día',round(len(B)/87,1))
# por ventaja y por si era favorito
for n,c in(('era favorito',lambda r,s:(r['pm']>=.5)==(s=='a')),('no lo era',lambda r,s:(r['pm']>=.5)!=(s=='a'))): f(n,[b for b in B if c(L[b[4]],b[5])])
# barajado: se reparte el resultado entre partidos con el mismo precio (±2 cént.) del mismo mes
rng=np.random.default_rng(2); print('tramos del precio medio: ',[(a,round(W[(M>=a)&(M<a+.05)].mean(),3),round(M[(M>=a)&(M<a+.05)].mean(),3),int(((M>=a)&(M<a+.05)).sum())) for a in(.6,.65,.7,.75,.8,.85,.9) if ((M>=a)&(M<a+.05)).sum()>20])
