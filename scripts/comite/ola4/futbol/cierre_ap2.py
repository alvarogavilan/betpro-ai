import sys,json;sys.path.insert(0,'/home/user/ag_datos/ola4/futbol')
from comun import *
from v_ap2 import ev_t
G=pd.read_pickle(O+'guarda_ap2.pkl');z=pd.read_pickle(O+'ap2.pkl')
def w(t,x,k='r'):r=est(x.f,x[k]);print(f'{t:58s} n{r[0]:5d} {100*r[1]:+6.1f}% z{r[2]:+5.2f}')
for u in('0','0.02'):
    b=G['AP2 total ganancia prevista >= '+u];w(f'total >= {u}, las tres fases juntas (solo informa)',b);w('   contra el cierre',b[b.cl.notna()],'cl')
    d=b.groupby('f').r.sum().sort_values();w('   sin los 5 mejores días',b[~b.f.isin(d.index[-5:])]);e=b.groupby('h').r.sum().sort_values();w('   sin los 3 mejores equipos',b[~b.h.isin(e.index[-3:])]);b=b.assign(r3=np.where(b.r>0,(b.r+1)*.97-1,b.r));w('   cuota 3 % peor',b,'r3')
# ¿tenía Bet365 la misma apertura cuando avisaba ESPN BET?
A=pd.read_pickle(O+'ap.pkl');P=A[A.to0.notna()];a=P[P.casa=='ESPN BET'];c=P[P.casa=='Bet365'];m=a.merge(c,on=['liga','id'],suffixes=('','_b')).merge(z[['div','id','lam0','mvl','lam']].rename(columns={'div':'liga'}),on=['liga','id'])
from v_ap2 import inv_t
po,_=potencia(m.qo0,m.qu0);m['l0']=inv_t(m.to0.values,po);pb,_=potencia(m.qo0_b,m.qu0_b);m['l0b']=inv_t(m.to0_b.values,pb);dz=(m.l0-m.l0b)
print('partidos con las dos aperturas',len(m),'| λ de apertura a menos de 0,1 goles:',round((dz.abs()<=.1).mean(),2),'| misma línea',round((m.to0==m.to0_b).mean(),2))
# señal calculada con ESPN BET (usa el λ previsto del cierre = lam0+mvl) y ganancia prevista en ESPN BET y en Bet365
m['pc']=m.lam0+m.mvl;eo,eu=ev_t(m.to0.values,m.pc.values,m.qo0.values,m.qu0.values);bo,bu=ev_t(m.to0_b.values,m.pc.values,m.qo0_b.values,m.qu0_b.values)
for s,x,y in(('Más',eo,bo),('Menos',eu,bu)):k=x>=.0;print(f'   {s}: señales ESPN BET {k.sum()}, también en Bet365 {(y[k]>=0).mean():.0%}')
json.dump(dict(regla='total de goles a la apertura; ganancia prevista >= 0,02 a la cuota de apertura; λ de cierre previsto = λ0 + recta',recta_total=dict(cte=None),nota='los coeficientes exactos salen de v_ap2.py, ajustados solo con 1/10/2023-31/12/2024; velocidad 0,22'),open(O+'congelado_apertura.json','w'),ensure_ascii=False)
