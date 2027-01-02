exec(open('curva.py').read().split("print('€ por")[0])
print('PRUDENTE: solo si las dos casas tienen la MISMA línea; € de más por 50 € al coger la mejor cuota de 2 (media de parejas)')
for d,S in SET.items():
    for l in 'OU':
        X=D[(D.dep==d)&D.n.isin(S)].drop_duplicates(['id','n']); q=X.pivot(index='id',columns='n',values='q'+l.lower())[[s for s in S]]; T=X.pivot(index='id',columns='n',values='to')[S]; u=X.pivot(index='id',columns='n',values='u'+l)[S]; A=[];I=[];M=[]
        for a,b in itertools.combinations(S,2):
            k=T[a].notna()&T[b].notna(); ig=k&(T[a]==T[b]); I.append(ig.sum()/max(k.sum(),1)); A.append((.5*(q[a]-q[b]).abs()*np.where(u[a]>0,1,0))[ig].mean())
        print(d,l,f'misma línea {100*np.mean(I):.0f}% de las veces · +{50*np.mean(A):.2f} €')
