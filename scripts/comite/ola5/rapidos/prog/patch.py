p='/home/user/ag_datos/ola5/rapidos/prog/util.py';s=open(p).read()
s=s.replace("    # lado\n","""    # liquidación: lo que falta en un mercado con resultado es una selección que murió antes = perdida
    falta=~u.res.isin(['winner','loser','voided','reduced','halted','deadheat','live']); u['falta']=falta
    w=(u.res=='winner').groupby(u.mid).transform('max'); lo=(u.res=='loser').groupby(u.mid).transform('max'); ns=u.groupby('mid').cid.transform('count')
    liqev=u.res.isin(['winner','loser']).groupby(u.ev).transform('max')
    u.loc[falta&w,'y']=0.
    u.loc[falta&~w&lo&(ns==2),'y']=1.
    u.loc[falta&~w&(ns>3)&u.tipo.str.contains('at least|nytime|ouble|hat-trick'),'y']=0.
    u.loc[falta&(ns==1)&liqev,'y']=0.
    # lado\n""");open(p,'w').write(s)
