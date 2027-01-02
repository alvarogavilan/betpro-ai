import io,contextlib,itertools
with contextlib.redirect_stdout(io.StringIO()): exec(open('parteA.py').read().split("print('REAL / ESPERADA")[0])
SET=dict(mlb=['Bet365','Betfair','Kambi','MGM','Caesars/WH'],nhl=['Bet365','Betfair','Kambi','MGM','Caesars/WH'],uni=['Betfair','Kambi','MGM','DraftKings'],ncaaf=['Bet365','PINNACLE','5Dimes & sportbet','BOVADA & bodog','JAZZ'],nfl=['Caesars/WH','Kambi','MGM','DraftKings'],prim=['Bet365','Caesars/WH','DraftKings','MGM'])
print('€ por apuesta de 50 € que se ganan de más al poder elegir entre k casas (media de todas las combinaciones), frente a 1 casa. real(±)/esperado')
for d,S in SET.items():
    for l in 'OU':
        X=D[(D.dep==d)&D.n.isin(S)&(D.ng>=3)].sort_values('ev'+l,ascending=False).drop_duplicates(['id','n']); e=X.pivot(index='id',columns='n',values='ev'+l)[S].dropna(); u=X.pivot(index='id',columns='n',values='u'+l).loc[e.index,S]; t=[]
        for k in range(1,len(S)+1):
            a=[];b=[]
            for c in itertools.combinations(range(len(S)),k):
                m=e.values[:,c].argmax(1); a.append(u.values[:,c][np.arange(len(e)),m]); b.append(e.values[:,c].max(1))
            t.append((np.mean(a,0),np.mean(b,0)))
        print(d,'Más' if l=='O' else 'Menos','n',len(e),' · '.join(f'{k+1} casas {50*(t[k][0]-t[0][0]).mean():+.2f}±{50*(t[k][0]-t[0][0]).std()/len(e)**.5:.2f}/{50*(t[k][1]-t[0][1]).mean():+.2f}' for k in range(1,len(S))))
