"""COMPENDIO: todas las reglas vivas (directo y antes del partido) en una sola cartera, enero-diciembre de 2027. 23/12/2026.
 1) Cada pista se encoge según su prueba: ventaja previa de una pista cualquiera ~ N(−3 %, 5 %) (perder el margen es lo normal); con su ROI histórico A CUOTA DE CASA y su error sale la ventaja probable.
    A lo medido en mercados de predicción se le quitan 5 puntos (coste de pagar cuota de casa).
 2) Solo se juega si aprueba SU examen en papel (ROI > 0 y z > 1,65, n previsto) y desde la fecha del examen. Se simula: ventaja verdadera → examen → meses jugados.
 3) Importe: 1/4 de Kelly sobre la ventaja encogida tras el examen, tope 100 €. Viento NFL: importe fijo (100 €; 50 € con saldo de 1.000).
 4) Pago anticipado: de combinada.py (±vaivén mensual incluido), × 0,83 por contar solo 1.ª y 2.ª división; prob. de que se confirme en papel 75 % (SUPUESTO mío, no medido); sin cubrir desde feb., cubierto desde abr.
 5) Las 15 ligas de fuera (combinada_mundo.txt, ligas_mundo_oferta.txt) suman aparte, desde abril; solo si se confirma Europa y, además, 80 % (SUPUESTO) de que Bet365 España ofrezca ahí el pago anticipado; × 0,83.
 6) Desde el 24/12: comisión de Betfair del 2 % (la que su ayuda oficial da para residentes en España); antes, 5 %.
 No suma: Más de 2,5 en la 1.ª parte (−6,6 % a precios reales), modelo único general, tenis, NBA, esports, tenis de mesa… (sin ventaja).
 Uso: python3 compendio.py [desviación previa, 0.05]"""
import sys,json,os,numpy as np
TAU=float(sys.argv[1]) if len(sys.argv)>1 else .05; MU=-.03; S=40000; r=np.random.default_rng(7); M=range(1,13)
def meses(d): return np.array([d.get(m,0) for m in M],float)
# nombre, momento, ROI a cuota de casa, z histórico (del ROI bruto), ROI bruto, cuota, apuestas por mes del año, n del examen, primer mes jugable de 2027 (13 = no llega en 2027), fecha del examen
C=[
('Hockey NHL: modelo único','directo',.108,2.98,.158,1.47,{m:45 for m in(1,2,3,4,10,11,12)},110,4,'15/03/2027'),
('Fútbol Asia/África/Oceanía: 0-0 al min 31 → Menos 1,5','directo',.079,1.13,.079,2.43,{m:27 for m in(1,2,3,4,5,8,9,10,11,12)},120,3,'28/02/2027'),
('Hockey europeo y AHL: local descansado, visitante que jugó ayer','antes',.21,2.56,.26,1.75,{**{m:22 for m in(1,2,3,10,11,12)},4:10},110,10,'12/05/2027'),
('Baloncesto universitario femenino: 3.er partido entre las mismas → Menos','antes',.101,2.86,.101,1.87,{3:150},150,13,'14/04/2027'),
('NRL: primeras 4 semanas → Menos','antes',.16,2.0,.16,1.95,{3:29},29,13,'05/10/2027'),
('AFL: viento ≥15 mph → Menos','antes',.158,1.5,.158,1.94,{m:2.2 for m in(4,5,6,7,8,9)},13,13,'05/10/2027'),
('MLB Wrigley: viento a favor → Más, en contra → Menos','antes',.084,2.1,.084,1.91,{m:7 for m in(4,5,6,7,8,9)},40,13,'octubre de 2027'),
('MLB: local con jet lag → visitante','antes',.101,2.14,.101,2.1,{m:5 for m in(4,5,6,7,8,9)},30,13,'octubre de 2027')]
NFL={1:(18,190),9:(55,375),10:(59,300),11:(59,300),12:(58,300)}   # €/mes y desviación con 100 € (los de la app)
PA={1000:(52,14,193),3000:(113,46,378),5000:(151,76,586),10000:(209,141,1152)}; EST=meses({1:1.13,2:1.21,3:1.05,4:1.54,5:1.05,6:.05,7:.07,8:1.11,9:1.22,10:1.5,11:1.01,12:1.06}); COB,CONF=.83,.75
MUN={1000:(12,46),3000:(41,153),5000:(69,254),10000:(139,482)}; EM=meses({1:42,2:82,3:112,4:60,5:82,6:5,7:91,8:221,9:155,10:222,11:155,12:39}); EM=EM/EM.mean(); CM=.8
def simula(K,dibuja=False):
    nfl=.5 if K==1000 else 1; T={}; tot=np.zeros((S,12)); cierto=np.zeros((S,12)); info=[]
    a=np.zeros((S,12))
    for m,(e,s) in NFL.items(): a[:,m-1]=r.normal(e*nfl,s*nfl,S)
    T['NFL viento → Menos']=a; cierto+=a; tot+=a
    c,s,v=PA[K]; ok=r.random(S)<CONF; mc=np.array([0]*3+[1]*9)*EST*c*COB; ms=np.array([0]+[1]*11)*EST*s*COB; mu=mc+ms; sd=v*np.sqrt(COB)*np.sqrt(np.clip(mu/(c+s)/COB,0,None)); a=ok[:,None]*r.normal(mu,np.maximum(sd,1e-9),(S,12)); T['Pago anticipado (2 goles) en fútbol']=a; tot+=a; info.append(('Pago anticipado (2 goles) en fútbol','antes',None,CONF,mu.sum(),'01/02 y 06/04/2027'))
    s,v=MUN[K]; o2=ok&(r.random(S)<CM); mu=np.array([0]*3+[1]*9)*EM*s*COB; a=o2[:,None]*r.normal(mu,np.maximum(v*np.sqrt(COB)*np.sqrt(mu/s/COB),1e-9),(S,12)); T['Pago anticipado en 15 ligas de fuera']=a; tot+=a
    for nom,mom,roi,z,bruto,o,nm,ne,d,ex in C:
        nm=meses(nm); se=bruto/z; w=TAU**2/(TAU**2+se**2); post=MU+w*(roi-MU); ps=TAU*np.sqrt(1-w); sd1=np.sqrt(o-1); e=r.normal(post,ps,S); x=r.normal(e,sd1/np.sqrt(ne)); ap=(x>0)&(x/(sd1/np.sqrt(ne))>1.65)
        w2=ps**2/(ps**2+sd1**2/ne); p2=post+w2*(x-post); st=np.where(ap,np.clip(.25*K*p2/(o-1),0,100),0); q=nm*(np.arange(1,13)>=d)
        a=r.normal((st*e)[:,None]*q,np.maximum(st[:,None]*sd1*np.sqrt(q),1e-9)); T[nom]=a; tot+=a; an=(st*e)*nm.sum()
        info.append((nom,mom,post,ap.mean(),an[ap].mean()/12 if ap.any() else 0,ex,(an.mean())/12,st[ap].mean() if ap.any() else 0,nm.sum()/12))
    return T,tot,cierto,info
out={}
print(f'ventaja previa N({MU:+.0%}, {TAU:.0%})')
for K in(1000,3000,5000,10000):
    T,tot,ci,info=simula(K); y=tot.sum(1); print(f'\n### SALDO {K} €')
    print(f"  demostrado hoy (viento NFL): {ci.mean(0).sum()/12:+.0f} €/mes de media en el año · con todo lo que apruebe su examen, 2027: {y.mean()/12:+.0f} €/mes (de {np.quantile(y,.1)/12:+.0f} a {np.quantile(y,.9)/12:+.0f}, 8 de cada 10 casos) · año verde {100*(y>0).mean():.0f}%")
    for k,a in T.items(): print(f'    {k[:70]:70} {a.mean(0).sum():+6.0f} € en 2027')
    pm={m:(round(ci[:,m-1].mean()),round(tot[:,m-1].mean()),round(100*(tot[:,m-1]>1e-3).mean()),round(np.quantile(tot[:,m-1],.1)),round(np.quantile(tot[:,m-1],.9))) for m in M}; print('    por mes (demostrado, con lo que apruebe, % verde, mes malo, mes bueno):',pm); out[K]=dict(mes=pm,anual=round(y.mean()),verde=round(100*(y>0).mean()),p10=round(np.quantile(y,.1)),p90=round(np.quantile(y,.9)),dem=round(ci.mean(0).sum()),partes={k:round(a.mean(0).sum()) for k,a in T.items()})
    if K==5000:
        print('\n  PISTAS (saldo 5.000 €)'); 
        for i in info[1:]: print(f'    {i[0][:72]:72} {i[1]:8} ventaja probable {100*i[2]:+.1f}% · aprueba {100*i[3]:.0f}% · si aprueba {i[4]:+.0f} €/mes de media en un año entero ({i[7]:.0f} € por apuesta, {i[8]:.0f}/mes) · examen {i[5]}')
        out['pistas']=[dict(n=i[0],mom=i[1],ventaja=round(100*i[2],1),aprueba=round(100*i[3]),si=round(i[4]),examen=i[5]) for i in info[1:]]
        full=ci.mean(0).sum()/12+sum(PA[K][:2])*COB*EST.sum()/12+MUN[K][0]*COB+sum(i[4] for i in info[1:]); print(f'  SI TODO APROBARA, año entero: {full:+.0f} €/mes'); out['techo5000']=round(full)
json.dump(out,open(os.path.join(os.path.dirname(os.path.abspath(__file__)),f'salida_{int(TAU*100)}.json'),'w'),ensure_ascii=False)
