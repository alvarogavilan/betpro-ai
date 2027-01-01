"""Auditor · base propia: une partidos, líneas y GFS propio y calcula la fórmula"""
import json,numpy as np,pandas as pd
A='/home/user/ag_datos/ola4/auditor/'
F=pd.read_pickle(A+'partidos.pkl').set_index('id',drop=False); L=pd.read_pickle(A+'lineas.pkl'); G=json.load(open(A+'gfs_propio.json'))
MOT=json.load(open('/home/user/betpro-ai/radar-betfair/src/beisbol-primavera.json')); AZ={k:v[3] for k,v in MOT['campos'].items()}
AZC={**AZ,'4309':40.,'2532':48.,'4629':30.}   # leídas por mí en el plano de OSM (JetBlue, Scottsdale, Sloan)
F=F[F.y<=2025].copy(); F[['T','U','V']]=[G.get(i,[np.nan]*3) for i in F.id]; loc=F.t.dt.tz_convert('America/Phoenix'); F['dia']=loc.dt.strftime('%Y-%m-%d'); F['d']=loc.dt.dayofyear; F['tot']=F.gl+F.gv
ORD=['Bet365','ESPN BET','DraftKings','Caesars Sportsbook (New Jersey)','MGM','Unibet','Westgate','Caesars Sportsbook','DraftKings (old)','BetfairSportsbook','PointsBet']
L=L[~L.casa.str.contains('Live')&L.casa.isin(ORD)].copy(); L['ord']=L.casa.map(ORD.index)
K=[-0.1448,-0.4397,0.5422,1.3194]
def linea(modo='orden',col=('to','qo','qu')):
    t,o,u=col; q=L[(L[t]>5)&L[o].notna()&L[u].notna()].copy(); q['l'],q['qO'],q['qM']=q[t],q[o],q[u]
    if modo!='orden' and modo!='mediana': q=q[q.casa==modo]
    return q.sort_values('ord').drop_duplicates('id').set_index('id')[['l','qO','qM','casa']]
def base(modo='orden',col=('to','qo','qu'),az=AZ,acortados=False,normal='otros',minn=8,todos=False,signo=1,giro=0):
    D=F.join(linea(modo,col),how='left'); D['az']=D.sede.map(az).astype(float); r=np.radians(D.az+giro); D['w']=signo*(D.U*np.sin(r)+D.V*np.cos(r)); D=D[D.w.notna()].copy()
    ov=1/D.qO+1/D.qM; D['ok']=D.l.notna()&ov.between(1,1.13)&((D.entv>=9)|acortados); H=D if todos else D[D.ok]; n=[]
    for x in D.itertuples():
        m=(H.sede==x.sede)&((H.d-x.d).abs()<=12)&((H.y<x.y) if normal=='antes' else (H.y!=x.y)); h=H[m]; cs=H[H.y<x.y].l if normal=='antes' else H[H.y!=x.y].l
        n.append((h.w.mean(),h['T'].mean(),cs.mean(),len(h)) if len(h)>=minn else (np.nan,np.nan,np.nan,len(h)))
    D[['nw','nt','c','nh']]=n; D=D[D.ok&D.nw.notna()].copy(); D['dw'],D['dt']=D.w-D.nw,D['T']-D.nt
    D['pl'],D['pt'],D['pw']=K[1]*(D.l-D.c),K[2]*D['dt']/5,K[3]*D.dw.clip(-20,20)/10; D['P']=K[0]+D.pl+D.pt+D.pw
    return pagar(D)
def pagar(D,j=0.):
    l=D.l+j; D['m']=np.where(D.tot<l,D.qM-1,np.where(D.tot==l,0,-1.)); D['o']=np.where(D.tot>l,D.qO-1,np.where(D.tot==l,0,-1.)); return D
def r(q,c='m'):
    if len(q)<5: return f'n {len(q)}'
    x=q[c]; m=x.mean(); s=(x-m).groupby(q.dia).sum(); z=m*len(q)/np.sqrt((s**2).sum()); return f"n {len(q)} {100*m:+.1f}% z {z:.2f} ac {100*(x>0).sum()/max((x!=0).sum(),1):.0f}%"
def zz(q,c='m'): x=q[c]; m=x.mean(); s=(x-m).groupby(q.dia).sum(); return m*len(q)/np.sqrt((s**2).sum())
def anos(q): return {int(y):r(v) for y,v in q.groupby('y')}
