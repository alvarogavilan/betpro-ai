"""Examen (PROTOCOLO.md). Uso: examen.py <tabla.pkl> [ciego 1,2,…]. Sin 'ciego' no calcula nada de la reserva."""
import sys,numpy as np,pandas as pd
U=pd.read_pickle(sys.argv[1]); s='a'
def liq(U,k,s='a',peor=0,q=1.):
    m=U.ph-U.pa
    if k in('Mas','Menos'): z=(U.pts-U['to_'+s])*(1 if k=='Mas' else -1)-peor; c=U['qo_'+s] if k=='Mas' else U['qu_'+s]
    elif k in('H','A'): z=m*(1 if k=='H' else -1); c=U['mh_'+s] if k=='H' else U['ma_'+s]
    else: z=(m+U['sp_'+s])*(1 if k=='hH' else -1)-peor; c=U['qsh_'+s] if k=='hH' else U['qsa_'+s]
    return pd.Series(np.where(z>0,c*q-1,np.where(z<0,-1.,0.)),U.index).where(z.notna()&c.notna())
def elige(U,L,**k):
    """L: Serie con el tipo de apuesta de cada partido (NaN = nada)"""
    r=pd.Series(np.nan,U.index)
    for t in L.dropna().unique(): r=r.where(L!=t,liq(U,t,**k))
    return r
def reglas(U,cp=None):
    o={}; v4=U.dv<=-10; fr=U.x<=-7.8; nt=~(v4|fr); B=pd.Series(np.nan,U.index,dtype=object); w=lambda m,t:B.where(~m.fillna(False).astype(bool),t)
    fh=U.mh_a<U.ma_a; fa=U.ma_a<U.mh_a; two=lambda m,th,ta,ch:w(m&ch[0],th).where(~(m&ch[1]).fillna(False).astype(bool),ta)
    fsh=U.sp_a<0; fsa=U.sp_a>0; o[1]=two(v4,'A','H',(fh,fa)); o[2]=two(v4,'hA','hH',(fsh,fsa)); o[3]=two(v4|fr,'hA','hH',(fsh,fsa)); o[4]=two(U.dv>=10,'hH','hA',(fsh,fsa))
    dh=U.hrh-U.hra; o[5]=two(v4,'A','H',(dh>=.4,dh<=-.4)); o[6]=two(U.dv>=10,'H','A',(dh>=.4,dh<=-.4)); sm=U.hrh+U.hra; e=U.fase==1; o[7]=w((U.dv>-10)&(U.dv<=-5)&(sm>=sm[e].quantile(2/3)),'Menos')
    o[8]=w((U.drh>=25)&~fr,'Menos'); o[9]=w(U.dpr>=8,'Menos'); o[10]=w(U.dpr<=-8,'Mas'); o[11]=w((U.dcr>=10)&(U.dv.abs()<5),'Menos'); o[12]=w(U.ll>=.3,'Menos'); o[13]=w((U.dgu>=12)&nt,'Menos')
    ch=U.fu3-U.fu; o[14]=w((ch<=-6)&~v4,'Menos'); o[15]=w(ch>=6,'Mas'); o[16]=w(((U.dv+U.dv3)/2<=-10)&(U.dv>-10),'Menos')
    ca=(U.tv-U.Tg>=10)&~U.neu.fillna(False).astype(bool); o[17]=w(ca,'H'); o[18]=w(ca,'hH'); o[19]=w(ca&~fr,'Menos')
    o[20]=w((U.n3h>=3)&(U.n3a>=3),'Mas'); pc=U.pch+U.pca; o[21]=w(pc>=pc[e].quantile(.9),'Mas'); d=U.pch-U.pca; o[22]=two(d.abs()>=150,'A','H',(d>=150,d<=-150)); o[23]=two(U.ay11h!=U.ay11a,'A','H',(U.ay11h,U.ay11a))
    o[24]=w((U.anth>=1)|(U.anta>=1),'Mas'); o[25]=w((U.nhoyh>=2)&(U.nhoya>=2)&(U.anth==0)&(U.anta==0),'Menos'); o[26]=two(v4,'H','A',(fh,fa)); o[27]=two(v4,'hH','hA',(fsh,fsa)); o[90]=o[9].where(nt); return o
NOM={1:'V4: no favorito gana',2:'V4: no favorito hándicap',3:'V4 o frío: no fav hándicap',4:'viento a favor: fav hándicap',5:'V4: contra el jonronero',6:'viento a favor: jonronero',7:'jonroneros y viento −5/−10 → Menos',8:'humedad +25 → Menos',9:'presión +8 → Menos',10:'presión −8 → Más',11:'cruzado +10 → Menos',12:'lluvia → Menos',13:'racha +12 → Menos',14:'viento gira en contra → Menos',15:'viento gira a favor → Más',16:'media −10 sin V4 → Menos',17:'visitante cálido: local gana',18:'visitante cálido: local hándicap',19:'visitante cálido → Menos',20:'4 en 4 días → Más',21:'muchos lanzamientos → Más',22:'el más cansado pierde',23:'ayer 11+ entradas pierde',24:'2.º del día → Más',25:'1.º de doble → Menos',26:'V4: favorito gana',27:'V4: favorito hándicap',90:'(9 sin V4 ni frío raro)'}
def st(u,dd):
    u=u.dropna(); n=len(u)
    if n<8: return n,np.nan,np.nan,np.nan
    r=u.mean(); g=(u-r).groupby(dd.reindex(u.index)).sum(); return n,(u>0).sum()/max((u!=0).sum(),1)*100,r*100,r/(np.sqrt((g**2).sum())/n)
tx=lambda a:'n %4d ac %4.1f ROI %+6.1f z %+5.2f'%a if a[1]==a[1] else 'n %4d'%a[0]
if __name__=='__main__':
    O=reglas(U); ci=[int(x) for x in sys.argv[3].split(',')] if len(sys.argv)>3 and sys.argv[2]=='ciego' else None
    if ci is None:
        for k in('Menos','Mas','H','A','hH','hA'): u=liq(U,k); print(f'{"base "+k:36s}',' | '.join(tx(st(u[U.fase==f],U.dd)) for f in(1,2)))
        for k,L in O.items(): u=elige(U,L); a=[st(u[U.fase==f],U.dd) for f in(1,2)]; print('PASA' if all(x[3]>1 for x in a) else '    ',f'{k:2d} {NOM[k]:34s}',' | '.join(map(tx,a)),'| ciego n',int(L[U.fase==3].notna().sum()))
    else:
        for k in('Menos','Mas','H','A','hH','hA'): print(f'{"base "+k:36s}',tx(st(liq(U,k)[U.fase==3],U.dd)))
        for k in ci: u=elige(U,O[k]); c=U.fase==3; print(k,NOM[k],'CIEGO',tx(st(u[c],U.dd)),'| 2026',tx(st(u[U.y==2026],U.dd)),'| campos reservados',tx(st(u[U.resv&(U.y<2026)],U.dd)),'| todo',tx(st(u,U.dd)),'| última línea',tx(st(elige(U,O[k],s='u')[c],U.dd)))
