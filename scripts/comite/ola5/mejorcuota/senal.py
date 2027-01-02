import sys,json,numpy as np,pandas as pd,warnings; warnings.filterwarnings('ignore'); C='/home/user/betpro-ai/scripts/comite/'; PK='/home/user/datos_bh/ncaab.pkl'; O='/home/user/ag_datos/ola5/mejorcuota/'
if sys.argv[1]=='arb':
    f=C+'ncaab_arbitros/afinado.py'; s=open(f).read(); sys.argv=[f,'/home/user/datos_bh/lib',PK,'/home/user/datos_bh/lib']; ns={'__file__':f,'__name__':'x'}; exec(compile(s.split("up=A.p.quantile")[0],f,'exec'),ns); P=ns['P']; json.dump(sorted(P.id.astype(str)),open(O+'ids_arb.json','w')); print(len(P))
else:
    f=C+'ncaab_memoria/memoria.py'; s=open(f).read(); sys.argv=[f,PK]; ns={'__file__':f,'__name__':'x'}; exec(compile(s.split("if __name__")[0],f,'exec'),ns); D=ns['D']; D['p']=ns['memo'](ns['s']('sede').where(D.neu),730,10); P=D[D.p<=-3.19]; json.dump(sorted(P.id.astype(str)),open(O+'ids_pista.json','w')); print('pista',ns['tx'](ns['inf'](P.uM)))
