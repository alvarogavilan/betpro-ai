# Congela los coeficientes (coef.json) y comprueba que la versión del directo da lo mismo que el estudio. Uso: congelar.py <espn> <ncaab.pkl> <papel> <estado_af.json.gz>
import sys,json,os
a=os.path.dirname(os.path.abspath(__file__)); exec(compile(open(a+'/afinado.py').read().replace("aqui=os.path.dirname(os.path.abspath(__file__))","aqui=a"),'af','exec'))
a=os.path.dirname(os.path.abspath(__file__)); X=A[F].values; mu,sd=X.mean(0),X.std(0); y=A.z.clip(-45,45); json.dump(dict(orden=F,mu=list(mu),sd=list(sd),b=list(b),media=float(y.mean()),umbral=float(u)),open(a+'/coef.json','w'),indent=1)
sys.path.insert(0,a); import afinada as M
E=M.nuevo(); ref={r.id:r.p for r in B.itertuples()}; dif=[]; n=0; na=lambda v:None if v!=v else float(v)
for fe,g in D.groupby('fecha',sort=True):
    ps=[]
    for r in g.itertuples():
        rr=r.ofic_s.split('|') if isinstance(r.ofic_s,str) and r.ofic_s else []
        if r.id in ref:
            p=M.prediccion(E,rr,[r.h,r.a],na(r.to),na(r.sp),r.temp); n+=1; dif.append(abs((p if p is not None else 99)-ref[r.id]))
        ps.append(dict(refs=rr,fta=na(r.fta),fou=na(r.fouls),eq=[r.h,r.a]))
    M.dia(E,ps,g.temp.iloc[0],fe.date())
print('paridad directo/estudio',n,'dif máx',max(dif)); M.guardar(E,sys.argv[4]); print('último',E['ultimo'],os.path.getsize(sys.argv[4]))
