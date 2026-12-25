"""Cuánto vale mejorar la cuota, y tamaño de apuesta. Uso: precio.py <dir>"""
import os,io,contextlib
s=open(os.path.dirname(os.path.abspath(__file__))+'/estudio.py').read()
with contextlib.redirect_stdout(io.StringIO()): exec(s[:s.index('rng=np')])
q=G[(G.fase!='-')&(G.bruto>=10)]; g,p,e=(q.x>0).sum(),(q.x<0).sum(),(q.x==0).sum(); n=len(q); print('regla vigente 2009-26: apuestas',n,'gana',g,'pierde',p,'devuelta',e,r(q),'| por temporada',round(n/18,1))
for o in(1.83,1.87,1.91,1.95,2.0): print('cuota',o,f'{100*(g*(o-1)-p)/n:+.1f}% → {100*(g*(o-1)-p)/n*44/100*100:+.0f} € por temporada de 44 apuestas de 100 €')
v=q.groupby('season').x.sum(); print('temporadas en verde',(v>0).sum(),'de',len(v)); pa=g/(g+p); 
for o in(1.87,1.91,1.95): k=(pa*o-1)/(o-1); print('Kelly completo a',o,f'{k:.1%}, un cuarto {k/4:.1%}')
rng=np.random.default_rng(1); W=rng.random((60000,44))
for B in(360,1000,2000,5000):
    t=[]
    for st in(10,25,50,100):
        s=np.full(60000,float(B)); viv=np.ones(60000,bool)
        for k in range(44): viv&=s>=st; s=np.where(viv,s+np.where(W[:,k]<pa,.87*st,-st),s)
        t.append(f'{st} €: {1-(viv&(s>=st)).mean():.0%} sin saldo, acaba en verde {(s>B).mean():.0%}')
    print('saldo',B,'acierto',round(pa,3),' · '.join(t))
