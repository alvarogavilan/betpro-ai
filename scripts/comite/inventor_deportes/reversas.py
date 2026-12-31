import re
src=open('pruebas_equipo.py').read(); exec(open('equipo.py').read().replace("def prueba(","def prueba_(")); 
G={}
def prueba(n,p,todo=False): G[n]=p
import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(src.replace('from equipo import *',''))
inv=lambda p:[(m,'mas' if l=='menos' else 'menos') for m,l in p]; g=lambda k:[v for n,v in G.items() if k in n][0]
print('REVERSAS')
v=[inv(g('fiesta '+l)) for l in('nba','nhl','ncaab')]
for l,x in zip(('NBA','NHL','NCAAB'),v): prueba_('R1 víspera de fiesta '+l+' → Más',x)
prueba_('R1 vísperas junto → Más',sum(v,[]))
prueba_('R2 día de colegio NCAAB → Más',inv(g('colegio ncaab'))); prueba_('R2 día de colegio NCAAW → Más',inv(g('colegio ncaaw'))); prueba_('R2 junto → Más',inv(g('P39 junto')))
prueba_('R3 NHL <=14:00 → Más',inv(g('P40'))); prueba_('R4 NFL cambio de hora → Más',inv(g('P43 NFL'))); prueba_('R5 NHL >=21:30 → Más',inv(g('P42 NHL'))); prueba_('R6 NHL mismo rival → Más',inv(g('P44 NHL')))
q=B[(B.liga=='nfl')&B.hn.eq('DAL')]; print(len(q),q.neu.mean(),q.hl.describe(),q.tz.unique(),q[['t','tl','hl']].head())
