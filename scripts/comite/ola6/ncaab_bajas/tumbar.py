"""Intento de tumbar lo que llegó a z≥2 en el CIEGO. Todo ya abierto: diagnóstico."""
import sys; sys.argv=['x']; exec(open('estudio.py').read().split("if __name__")[0])
for n in('UNI TOTAL R61≥3','UNI TOTAL TODO≥3','UNI HCP E≥1.5'):
    l,f,k=V[n]; X=l.X; T=n.split()[1]=='TOTAL'; u=f(); ve=[l.epo==e for e in(1,2,3)]; L=lambda nm,u,kk=True:print(f'  {nm:42s}',' | '.join(F(l.res(u,kk&e)) for e in ve))
    print('\n==',n); L('tal cual',u); L('medio punto peor',f(.5)); L('un punto peor',f(1.)); 
    dec=lambda c:np.where(np.isfinite(u),np.where(u>0,c-1,np.where(u<0,-1.,0.)),np.nan); L('a 1,87 fijo',dec(1.87)); L('a 1,83 fijo',dec(1.83))
    for z in(3,2,1): L(f'nivel {z}',u,l.niv==z)
    print('  por temporada',' '.join('%d:%d/%+.0f%%'%(y%100,*l.res(u,X.temp.values==y)[:2]) for y in range(2007,2027)))
    c=X.casa.fillna('').replace('','SBR').values; print('  ciego por casa',{q:F(l.res(u,ve[2]&(c==q))) for q in pd.Series(c[ve[2]]).value_counts().index[:6]})
    # lado y movimiento de la línea
    if T:
        x=l.t(n.split()[2].split('≥')[0]); L('solo Menos',u,x>0); L('solo Más',u,x<0); mv=-np.sign(x)*(X.to-X.too).values; er=-np.sign(x)*(l.tt-X.to.values); K='t'
    else:
        x=l.m('E'); mv=np.sign(x)*(X.sp-X.spo).values; er=-np.sign(x)*(l.mg+X.sp.values); K='m'; L('contra el local',u,x>0); L('contra el visitante',u,x<0); fav=np.where(x>0,X.sp<0,X.sp>0); L('el cojo es favorito',u,fav); L('el cojo no es favorito',u,~fav)
    L('la línea ya se movió ≥1 a nuestro lado',u,np.nan_to_num(mv,nan=-99)>=1); L('línea quieta o en contra',u,np.nan_to_num(mv,nan=99)<1)
    print('  movimiento medio de la línea a nuestro lado',[round(float(np.nanmean(mv[k&e])),2) for e in ve],'| puntos que aún sobran al cierre',[round(float(np.nanmean(er[k&e])),2) for e in ve])
    # parte ya sabida / estreno
    a=np.abs((l.t if T else l.m)('H')); b=np.abs((l.t if T else l.m)('E')); L('pesa más quien ya faltaba',u,a>b); L('pesa más el estreno',u,b>=a)
    mes=pd.Series(l.dia).dt.month.values; L('nov-dic',u,np.isin(mes,[11,12])); L('enero-feb',u,np.isin(mes,[1,2])); L('marzo-abr',u,np.isin(mes,[3,4]))
    q=ve[2]&k&np.isfinite(u); d=pd.Series(u[q]).groupby(l.dia[q]).sum().nlargest(5).index; print('  ciego sin 5 mejores días',F(l.res(u,ve[2]&~np.isin(l.dia,d.values))))
    eqs=np.r_[X.he.values[q],X.ae.values[q]]; t=pd.Series(np.r_[u[q],u[q]]).groupby(eqs).sum().nlargest(3).index; print('  ciego sin 3 mejores equipos',F(l.res(u,ve[2]&~X.he.isin(t).values&~X.ae.isin(t).values)))
    # azar: mismo mes-temporada, misma proporción de lados
    rg=np.random.default_rng(1); lado=x>0; ua=l.uT(np.ones(len(X),bool),False) if T else l.uH(False*np.ones(len(X),bool),np.ones(len(X),bool)); ub=l.uT(np.zeros(len(X),bool),np.ones(len(X),bool)) if T else l.uH(np.ones(len(X),bool),np.zeros(len(X),bool))
    for e in(0,2):
        me=pd.Series(l.dia).dt.strftime('%Y%m').values; kk=np.flatnonzero(k&ve[e]&np.isfinite(u)); S=np.zeros(1000); 
        for m_ in np.unique(me[kk]):
            pool=np.flatnonzero((me==m_)&ve[e]&np.isfinite(ua)); s=kk[me[kk]==m_]
            for r in range(1000): o=rg.choice(pool,len(s),replace=False); S[r]+=np.where(lado[s],ua[o],ub[o]).sum()
        S/=len(kk); print('  azar',['ENTRENO','','CIEGO'][e],'media %+.1f%%, lo iguala %.1f%%'%(100*S.mean(),100*(S>=u[kk].mean()).mean()))
