import sys; src=open('lineas.py').read(); ini=src.split('for k,d in L.items():')[0]; exec(ini)
for k,cut,nom in(('ncaaw',81.3,'C1'),('college-football',47.2,'C2')):
    d=prep(L[k]); a,cc=d.dia.iloc[len(d)//2],d.dia.iloc[3*len(d)//4]; f=np.where(d.dia<a,0,np.where(d.dia<cc,1,2)); m=(d.F>=cut)&((d.D>7)|(nom=='C1'))
    for i in(0,1): print(nom,'fase',i,'%+.1f%% z %.2f n %d'%((lambda e,z,w:(100*e,z,w))(*r(d[m&(f==i)],'mas'))),'x medio',d.x[m&(f==i)].mean().round(2)); 
    print('  error del hándicap dentro/fuera',(d.ph-d.pa+d.sp)[m&(f<2)].std().round(1),(d.ph-d.pa+d.sp)[~m&(f<2)].std().round(1),'| cuota media Más',d.qo[m&(f<2)].between(1.6,2.3).mean().round(2), d.qo[m&(f<2)&d.qo.between(1.6,2.3)].mean().round(3),'| ciego n',(m&(f==2)).sum())
