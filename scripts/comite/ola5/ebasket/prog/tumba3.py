import io,contextlib,runpy,collections
with contextlib.redirect_stdout(io.StringIO()): g=runpy.run_path('/home/user/ag_datos/ola5/ebasket/prog/tumba.py')
globals().update({k:g[k] for k in('B','L','np','compra','datetime','NY')})
# barajado: cada apuesta se cambia por otra compra al min 7 del MISMO mes y precio (±2 cént.) de cualquier partido
P=collections.defaultdict(list)
for r in L:
    for s in 'ab':
        y=compra(r,s,r['t']+420,1)
        if y: P[datetime.datetime.fromtimestamp(r['t'],NY).month,round(y[2]/.04)].append(y[0]/1)
G=sum(b[0] for b in B); C=sum(b[1] for b in B); rng=np.random.default_rng(3); K=[(datetime.datetime.fromtimestamp(b[3],NY).month,round(b[2]/.04)) for b in B]; S=np.zeros(1000)
for k,n in collections.Counter(K).items(): a=np.array(P[k]); S+=a[rng.integers(0,len(a),(1000,n))].sum(1)
print(f'real {100*G/C:+.1f}% · barajado media {100*S.mean()/C:+.1f}% · iguales o mejores {(S>=G).sum()} de 1000')
