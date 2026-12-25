"""Lluvia → más goles: ¿aguanta? Uso: tumbar.py <futbol_tiempo.csv.gz> <fd_europa.parquet>. Exploratorio (la pista ya se había visto el 22/12)."""
import sys,os,io,contextlib
s=open(os.path.dirname(os.path.abspath(__file__))+'/../viento_futbol_betfair/goles.py').read(); s=s.replace("os.path.dirname(os.path.abspath(__file__))+'/estudio.py'","AQ+'/../viento_futbol_betfair/estudio.py'"); AQ=os.path.dirname(os.path.abspath(__file__))
with contextlib.redirect_stdout(io.StringIO()): exec(s[:s.index("for n,m in(('viento 0-10'")])
D=T[T.lluvia.notna()].copy(); D['tem']=np.where(D.fecha.dt.month>=7,D.fecha.dt.year,D.fecha.dt.year-1); print('con dato de lluvia',len(D),D.f.value_counts().to_dict())
c=D.groupby(['div','f']).apply(lambda d:d.g.sum()/d.l0.sum()); D['l0']*=[c[(a,b)] for a,b in zip(D['div'],D.f)]   # quita también el sesgo de cada liga y época
R=D.lluvia
for n,m in(('0 mm',R==0),('0-0,5',(R>0)&(R<=.5)),('0,5-1',(R>.5)&(R<=1)),('1-2',(R>1)&(R<=2)),('2-3',(R>2)&(R<=3)),('3-5',(R>3)&(R<5)),('5-8',(R>=5)&(R<8)),('≥8',R>=8),('≥2',R>=2),('≥3',R>=3),('≥5',R>=5),('≥5 hora real',(R>=5)&D.hora_ok.astype(bool)),('≥5 hora supuesta',(R>=5)&~D.hora_ok.astype(bool)),('≥5 estación <12 km',(R>=5)&(D.dist_est<12)),('≥5 estación ≥12 km',(R>=5)&(D.dist_est>=12)),('≥5 temp ≥12',(R>=5)&(D.temp>=12)),('≥5 temp <12',(R>=5)&(D.temp<12)),('≥5 viento <20',(R>=5)&(D.viento<20)),('≥5 viento ≥20',(R>=5)&(D.viento>=20))): fila(n,D[m])
for t,h in(('por país, ≥3 mm','pais'),('por temporada, ≥3 mm','tem')):
    print(t); [print(f"  {p}: n {len(d)} {100*(d.g.sum()/d.l0.sum()-1):+.1f}%",end=' ·') for p,d in D[R>=3].groupby(h) if len(d)>=30]; print()
Q=D[R>=5]; b=np.random.default_rng(1); zz=[(lambda d:(d.g.sum()/d.l0.sum()-1))(Q.sample(len(Q),replace=True,random_state=int(i))) for i in range(400)]; print('≥5 mm intervalo 95 %:',np.percentile(zz,[2.5,97.5]).round(3))
aleat=[(lambda d:d.g.sum()/d.l0.sum()-1)(D.sample(len(Q),random_state=i)) for i in range(400)]; print('al azar, máximo de 400 sorteos del mismo tamaño:',round(max(aleat),3))
o=T['PC>2.5'].reindex(Q.index); 
for n,col in(('Bet365 cierre','B365C>2.5'),('Pinnacle cierre','PC>2.5'),('mejor cuota','MaxC>2.5'),('Betfair real (sin com.)','BFEC>2.5')):
    for nm,mm in(('≥3',R>=3),('≥5',R>=5)):
        q=D[mm&D[col].notna()&(D[col]>1.01)]; x=np.where(q.y==0,q[col]-1,-1); print(f'Más 2,5 {nm} mm a {n}: n {len(q)} acierta {(q.y==0).mean():.1%} cuota {q[col].mean():.2f} {100*x.mean():+.1f}% z {x.mean()/x.std()*len(x)**.5:+.2f}')
# descanso: ¿1.ª o 2.ª parte?
h=(Q.HTHG+Q.HTAG); print('goles 1.ª parte',round(h.mean(),3),'2.ª',round((Q.g-h).mean(),3),'| normal 1.ª',round((D.HTHG+D.HTAG).mean(),3),'2.ª',round((D.g-D.HTHG-D.HTAG).mean(),3)); print('estadísticas ≥5 mm frente al resto:',{k:round(Q[k].mean()/D[k].mean()-1,3) for k in('HS','AS','HST','AST','HC','AC')})
print('partidos al mes ≥5 (con dato):',round((Q.f=='C').sum()/53,1),'fuentes',D.fuente_t.value_counts().to_dict())
