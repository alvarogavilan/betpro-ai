import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('nhl_goles.py').read())
print(d.groupby([d.f.str[:7],'tipo']).size().unstack().to_string())
for a,b in((0,0),(0,2)):
    s=h.rest.between(a,b); print('goles faltan',a,b,'a uno',z((h.goals-h.c_goals/h.n)[s&M],h.k[s&M]),'marca',round((h.goals>0)[s&M].mean(),3),'esperado',round((1-np.exp(-h.c_goals/h.n))[s&M].mean(),3),'| lejos',z((h.goals-h.c_goals/h.n)[s&V],h.k[s&V]),'marca',round((h.goals>0)[s&V].mean(),3),'esp',round((1-np.exp(-h.c_goals/h.n))[s&V].mean(),3))
g=j[j.tipo=='Total Goals']; mg=g.c_goals.isin([19,29,39,49]); 
for a,b in((0,0),(0,2),(3,10)): s=g.rest.between(a,b); print('Más 0,5 goles faltan',a,b,'| a un gol',z(r(g[s&mg])),{int(y):z(r(x)) for y,x in g[s&mg].groupby('season')},'prob casa',round((1/g.oo)[s&mg].mean(),3),'marca',round((g.y>0)[s&mg].mean(),3),'| lejos',z(r(g[s&g.c_goals.between(15,60)&~mg])))
# tiros: mejora de la probabilidad de superar la línea típica
ln=np.floor(h.ms)+.5; ln=np.where(h.ms%1<.3,np.floor(h.ms)-.5,np.floor(h.ms)+.5)
for nom,s in(('a un gol, último partido',(h.rest==0)&M),('a un gol, 3 últimos',(h.rest<=2)&M),('lejos, 3 últimos',(h.rest<=2)&V),('a un gol, resto temporada',(h.rest>10)&M)): print(nom,'supera la línea típica',round((h.shots_on_goal>ln)[s].mean(),3),'n',s.sum())
x=t[(t.rest<=2)&t.c_goals.isin([19,29,39,49])]; print(x[['f','nom','c_goals','ms','lo','oo','ou','y']].to_string())
# equipos: con algo en juego? defensas/delanteros
