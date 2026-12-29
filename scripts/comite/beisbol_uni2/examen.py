"""Uso: examen.py <dir datos> [ciego]. Ver PROTOCOLO.md. Sin «ciego» no carga 2026; con «ciego» enseña solo lo que pasó."""
import sys,os,warnings; warnings.filterwarnings('ignore'); sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from base import *
CI='ciego' in sys.argv; D=tabla(sys.argv[1],CI); E=D[D.f==1]; V=[]; md=D.d.str[5:]; T=D['T']; fr=T<=10; z=D.pts-D.to
D['uF']=D.uH.where(D.phome>=.5,D.uA); D['uD']=D.uA.where(D.phome>=.5,D.uH); D['qd']=D[['qh','qa']].max(axis=1); D['qf']=D[['qh','qa']].min(axis=1); fav=D[['phome']].assign(b=1-D.phome).max(axis=1)
D['uMx']=np.where(D.pts<D.tmax,.87,np.where(D.pts>D.tmax,-1,0)); D['uOx']=np.where(D.pts>D.tmin,.87,np.where(D.pts<D.tmin,-1,0))
a=lambda n,m,u:V.append((n,m,u)); b=lambda n,m:(a(n+' → Más',m,'uO'),a(n+' → Menos',m,'uM'))
a('densidad ≥p90 → Menos',D.rho>=E.rho.quantile(.9),'uM'); a('densidad ≤p10 → Más',D.rho<=E.rho.quantile(.1),'uO'); a('humedad ≥85 → Menos',D.HR>=85,'uM'); a('humedad ≤35 → Más',D.HR<=35,'uO'); b('altitud ≥1000',D.alt>=1000); a('lluvia → Menos',D.ll>=.2,'uM')
a('frío noche → Menos',fr&(D.h>=18),'uM'); a('frío viento en contra → Menos',fr&(D.fuera<=-5),'uM'); a('frío línea ≥13 → Menos',fr&(D.to>=13),'uM'); a('frío favorito local → Menos',fr&(D.phome>=.65),'uM')
for n,u in(('local','uH'),('visitante','uA'),('favorito','uF'),('no favorito','uD')): a('frío → '+n,fr,u)
N=(D.alat>=39)&(D.lat<=35.5)&(md<'03-15'); a('norte en el sur → Menos',N,'uM'); a('norte en el sur → visitante',N,'uA'); a('norte en el sur → local',N,'uH')
for n,m in(('viernes',D.dow==4),('sábado',D.dow==5),('domingo',D.dow==6),('martes-miércoles',D.dow.isin([1,2])),('3.er partido',D.serie==3),('18-31 mayo',md.between('05-18','05-31')),('junio',md>='06-01'),('Omaha',md>='06-12'),('≤ 5 marzo',md<='03-05'),('noche',D.h>=18),('día',D.h<17),('línea ≥14,5',D.to>=14.5),('línea ≤10,5',D.to<=10.5),('favorito ≥85 %',fav>=.85),('parejo',fav<=.55),('ayer ≥18',D.ayer>=18),('ayer ≤7',D.ayer<=7)): b(n,m)
a('casas distintas → Menos en la alta',D.tmax-D.tmin>=1,'uMx'); a('casas distintas → Más en la baja',D.tmax-D.tmin>=1,'uOx')
mv=D['cl']-D['op']; cc=D.cl==D.to
for n,m in(('sube ≥1',(mv>=1)&cc),('baja ≥1',(mv<=-1)&cc)): b(n,m)
a('local',D.phome.notna(),'uH'); a('visitante',D.phome.notna(),'uA'); a('fav local',D.phome>.5,'uH'); a('fav visitante',D.phome<.5,'uA'); a('no fav local',D.phome<.5,'uH'); a('no fav visitante',D.phome>.5,'uA'); a('cuota ≥3,5',D.qd>=3.5,'uD'); a('favorito ≤1,25',D.qf<=1.25,'uF'); a('no fav local domingo',(D.phome<.5)&(D.dow==6),'uH'); a('favorito viernes',D.dow==4,'uF')
def zz(u): u=u.dropna(); return u.mean()/(u.std()/len(u)**.5) if len(u)>9 and u.std()>0 else 0
base={f:D.uM[D.f==f].mean() for f in(1,2,3)}; n=0
print('variantes',len(V),'| base Menos',{k:round(100*v,1) for k,v in base.items()})
for k,m,u in V:
    A,B=D[u][m&(D.f==1)],D[u][m&(D.f==2)]; p=zz(A)>1 and zz(B)>1; n+=p
    if not CI: print(f'{"PASA" if p else "    "} {k:36s}| {inf(A)} | {inf(B)}')
    elif p: C=D[u][m&(D.f==3)]; print(f'{k:36s}| {inf(A)} | {inf(B)} | CIEGO {inf(C)}')
print('pasan',n)
if CI:
    print('\nRegla vigente ≤ 10 °C, 2026 solo con el sitio bueno:',inf(D.uM[fr&(D.f==3)]),'| ≤ 12',inf(D.uM[(T<=12)&(D.f==3)]),'| ≤ 14',inf(D.uM[(T<=14)&(D.f==3)]),'| todo lo fiable',inf(D.uM[T.notna()&(D.f==3)]))
    print('2024-25 con el sitio bueno',inf(D.uM[fr&(D.f<3)]))
