"""Las ocho reglas del PROTOCOLO. El ciego solo se imprime si ENTRENO y ELEGIR salen > 0 con z > 1."""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from precios import *; import lax_tiempo as LT
rng=np.random.default_rng(1)
def regla(nom,K,lado,placebos={}):
    """K: partidos con precio válido de un mercado, ordenados; lado: 'h','a' o None por partido"""
    K=K[K.ok].copy(); lado=lado.reindex(K.index); K['f']=fases(K); K['r']=np.where(lado=='h',roi(K.ph,K.yh),np.where(lado=='a',roi(K.pa,K.ya),np.nan)); d=K.t.dt.date; B=K.r.notna(); ver=True; tx=[]
    for f in('EN','EL','CI'):
        m=B&(K.f==f); s=res(K.r[m].values,d[m]) 
        if f=='CI' and not ver: tx.append('CIEGO cerrado'); break
        tx.append(f'{f} {s}'); ver&=('z' in s and float(s.split('z ')[1])>1 and s[0]=='+')
    print(f'{nom}: '+' | '.join(tx))
    m=B&(K.f!='CI') if not ver else B
    if m.sum()>=5:
        P=np.where(lado=='h',K.ph,K.pa); print(f'      {"todo" if ver else "EN+EL"} acierto {100*np.where(lado=="h",K.yh,K.ya)[m].mean():.0f}% precio medio {P[m].mean():.2f}',res(K.r[m].values,d[m]))
        for f2,(l2) in placebos.items():
            l2=l2.reindex(K.index); r2=np.where(l2=='h',roi(K.ph,K.yh),np.where(l2=='a',roi(K.pa,K.ya),np.nan)); q=~np.isnan(r2)&((K.f!='CI') if not ver else True); print('      placebo',f2,res(r2[q],d[q]))
    return K
S=lambda K,c,v:pd.Series(np.where(c,v,None),index=K.index)
def previos(G):
    """por equipo, lista de (t, sede/local) de sus partidos"""
    P=collections.defaultdict(list)
    for r in G.sort_values('t').itertuples(): P[r.h].append((r.t,r.h,r.a,r.h,r.gh,r.ga)); P[r.a].append((r.t,r.h,r.a,r.a,r.gh,r.ga))
    return P
if __name__=='__main__':
    # --- lacrosse
    G=espn('mens-college-lacrosse'); K=kalshi(['KXNCAAMLAXGAME'],G); W=LT.tiempo().set_index('id'); K['Vr'],K['Tr']=K.id.map(W.Vr),K.id.map(W.Tr); nf=np.where(K.ph<K.pa,'h','a'); malo=(K.Vr>=6)|(K.Tr<=-6)
    regla('L1 mal tiempo raro -> no favorito',K,S(K,malo,nf),{'no favorito con tiempo normal':S(K,K.Vr.notna()&~malo,nf)})
    P=previos(G); dias=lambda e,t:min([(t-x[0]).total_seconds()/86400 for x in P[e] if x[0]<t-pd.Timedelta(hours=3)],default=99)
    a=np.array([dias(r.h,r.t) for r in K.itertuples()]); b=np.array([dias(r.a,r.t) for r in K.itertuples()]); regla('L2 jugó hace <=3 días -> el descansado',K,S(K,(a<=3.3)&(b>3.3),'a').where((a<=3.3)&(b>3.3),S(K,(b<=3.3)&(a>3.3),'h')))
    # --- hockey
    G=espn('mens-college-hockey'); K=kalshi(['KXNCAAHGAME','KXNCAAHOCKEYGAME'],G); P=previos(G); L=[]; 
    for r in K.itertuples():
        x=[q for q in P[r.h] if 12<(r.t-q[0]).total_seconds()/3600<40 and q[1]==r.h and q[2]==r.a]; L.append(None if not x or float(x[-1][4])==float(x[-1][5]) else ('a' if float(x[-1][4])>float(x[-1][5]) else 'h'))
    L=pd.Series(L,index=K.index,dtype=object); regla('H1 repetición de ayer -> el que perdió',K,L,{'el que ganó ayer':L.map({'h':'a','a':'h'}),'mismo lado, partidos sin repetición (local)':S(K,L.isna(),'h')})
    # H2 total de ESPN con memoria de pista
    G['gh'],G['ga']=pd.to_numeric(G.gh),pd.to_numeric(G.ga); G['tot']=G.gh+G.ga; G=G.sort_values('t'); o=[]
    casa,fuera=collections.defaultdict(list),collections.defaultdict(list)
    for r in G.itertuples():
        if r.od:
            x=[q for q in r.od if q['overUnder']]; 
            if x and len(casa[r.h])>=12 and len(fuera[r.h])>=8:
                q=x[-1]; ef=np.mean(casa[r.h][-40:])-np.mean(fuera[r.h][-40:]); o.append((r.t,ef,q['overUnder'],q['overOdds'],q['underOdds'],r.tot,r.h))
        casa[r.h].append(r.tot); fuera[r.a].append(r.tot)
    o=pd.DataFrame(o,columns='t ef L qo qu tot h'.split()); dc=lambda a:np.where(a.abs()>=100,np.where(a>0,1+a/100,1+100/a.abs()),np.nan); o['co'],o['cu']=dc(pd.to_numeric(o.qo)),dc(pd.to_numeric(o.qu)); o=o.dropna().reset_index(drop=True); o['f']=fases(o)
    o['r']=np.where(o.ef<=-.5,np.where(o.tot<o.L,o.cu-1,np.where(o.tot==o.L,0,-1)),np.where(o.ef>=.5,np.where(o.tot>o.L,o.co-1,np.where(o.tot==o.L,0,-1)),np.nan)); 
    for f in('EN','EL'): m=o.r.notna()&(o.f==f); print('H2 memoria de pista',f,res(o.r[m].values,o.t[m].dt.date))
    G['ef']=G.tot; print('   goles por pista (local, n>=30):',G.groupby('h').tot.agg(['mean','size']).query('size>=30')['mean'].sort_values().round(1).iloc[[0,1,2,3,-4,-3,-2,-1]].to_dict())
    # --- béisbol latino
    ALT={'Diablos Rojos del Mexico':2240,'Pericos de Puebla':2135,'Guerreros de Oaxaca':1555,'Bravos de Leon':1815,'Rieleros de Aguascalientes':1880,'Saraperos de Saltillo':1600,'Caliente de Durango':1890,'Dorados de Chihuahua':1435,'Charros de Jalisco':1566,'Conspiradores de Queretaro':1820,'Algodoneros Union Laguna':1120}
    GM=mlb([23]); GI=mlb([17]); KM=kalshi(['KXLMBGAME'],GM); al=lambda s:s.map(ALT).fillna(300); c=(al(KM.h)>=1400)&(al(KM.a)<1000)
    regla('M1 altura, primer partido de la serie -> local',KM,S(KM,c&(KM.sg==1),'h'),{'altura, resto de la serie':S(KM,c&(KM.sg>1),'h'),'local sin altura, primer partido':S(KM,~c&(KM.sg==1),'h')})
    x=GM[GM.y>=2021] if 'y' in GM else GM; x=x[x.tipo=='R']; c=(al(x.h)>=1400)&(al(x.a)<1000); print('   sin dinero 2021-26, gana el local: altura 1.º',(x.gh>x.ga)[c&(x.sg==1)].agg(['mean','size']).round(3).tolist(),'altura resto',(x.gh>x.ga)[c&(x.sg>1)].agg(['mean','size']).round(3).tolist(),'sin altura',(x.gh>x.ga)[~c].agg(['mean','size']).round(3).tolist())
    KI=pd.concat([kalshi([f'KX{s}GAME'],GI).assign(lg=s) for s in('LMP','LIDOM','LVBP','LBPRC','ABL')]); K=pd.concat([KM.assign(lg='LMB'),KI]).sort_values('t').reset_index(drop=True)
    def viaje(G,T):
        U=collections.defaultdict(list)
        for r in G.sort_values('t').itertuples(): U[r.h].append((r.t,r.sid)); U[r.a].append((r.t,r.sid))
        def uno(r):
            y=lambda e:[q for q in U[e] if 10<(r.t-q[0]).total_seconds()/3600<36 and (q[0]-pd.Timedelta(hours=8)).date()!=(r.t-pd.Timedelta(hours=8)).date()]
            v,l=y(r.a),y(r.h); return bool(v) and v[-1][1]!=r.sid and (not l or l[-1][1]==r.sid)
        return np.array([uno(r) for r in T.itertuples()],bool)
    GG=pd.concat([GM,GI]); v=viaje(GG,K); regla('W1 autobús de noche -> local',K,S(K,v,'h'),{'local sin esa situación':S(K,~v,'h')})
    for n,g in(('Liga Mexicana',GM),('invierno',GI)):
        g=g[g.tipo=='R']; v=viaje(GG,g); w=(g.gh>g.ga); print('   sin dinero 2021-26',n,'gana el local: autobús',w[v].agg(['mean','size']).round(3).tolist(),'resto',w[~v].agg(['mean','size']).round(3).tolist())
