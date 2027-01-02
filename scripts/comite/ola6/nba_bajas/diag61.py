import sys; sys.argv=['x']; exec(open('control.py').read().split("for n,k in((")[0])
x=col(base&(m.am>=20)); T=X.temp.values if 'temp' in X else None
def L(n,u,k): print(f'{n:30s}',' | '.join('n {} {:+.1f}% z{:+.2f}'.format(*res(u,k&(epo==e))) for e in(1,2,3)),'| todo n {} {:+.1f}% z{:+.2f}'.format(*res(u,k)))
al=np.ones(len(x),bool)
for c in (2,3,4,5,6,8): L(f'corte {c}',np.where(x>=c,W['U'],np.where(x<=-c,W['O'],np.nan)),al)
L('solo Menos, 4',np.where(x>=4,W['U'],np.nan),al); L('solo Más, 4',np.where(x<=-4,W['O'],np.nan),al)
mv=(X.to_c-X.to_o).values
u=np.where(x>=4,W['U'],np.where(x<=-4,W['O'],np.nan)); s=np.sign(x)
L('línea ya movida a favor ≥1',u,np.nan_to_num(-s*mv,nan=-99)>=1); L('línea quieta o en contra',u,np.nan_to_num(-s*mv,nan=99)<1)
if T is not None:
    for t in np.unique(T): r_=res(u,T==t); print(t,'n {} {:+.1f}% z{:+.2f}'.format(*r_),end=' · ')
