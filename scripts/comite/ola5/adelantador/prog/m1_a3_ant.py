import sys; sys.argv=['x','2021,2022,2023,2024,2025']
s0=open('m1_a3_tumba.py').read().split("if __name__")[0].replace('(G.temp>2010)','(G.temp>=2010)'); exec(s0)
A=rareza(G); print(A.groupby('temp').size().to_dict()); vs=[y for y in range(2010,2014)]
# entrenar con 2014-26: se engaña a pred sumando 100 a los años antiguos
B=A.copy(); B.loc[B.temp<2014,'temp']+=100; ys=sorted(B.temp[B.temp>2100].unique()); q,lo,hi=pred(B,ys,quita=ys); S=B[q<=lo]; M=B[q>=hi]
print('ANT Menos 2010-13',r(g(S),S),{int(y)-100:r(g(x),x) for y,x in S.groupby('temp')},'media peor',r(g(S,e=-.5),S),'cierre',r(g(S,'ci','cu'),S)); print('ANT Más (informativo)',r(g(M,mas=1,q='qo'),M),'media peor',r(g(M,mas=1,q='qo',e=-.5),M))
q,lo,hi=pred(A,[y for y in range(2014,2027) if y!=2020]); Z=pd.concat([A[q<=lo],S]); print('T8 total 2010-26',r(g(Z),Z),'media peor',r(g(Z,e=-.5),Z))
k=(A[q<=lo].temp>2020); x=A[q<=lo][k]; u=g(x); db=u.groupby(x.d).sum().nlargest(5).index; vb=u.groupby(x.venue).sum().nlargest(1).index; z=x[~x.d.isin(db)&~x.venue.isin(vb)]; print('T6 2021-26 sin 5 días ni mejor campo',r(g(z),z))
