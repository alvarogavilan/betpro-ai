# tabla de árbitros (reutiliza afinado.py tal cual) → arb.pkl
import sys,os
C='/home/user/betpro-ai/scripts/comite/ncaab_arbitros'
G={'__file__':C+'/examen.py','__name__':'x'}; exec(compile(open(C+'/afinado.py').read().replace("aqui=os.path.dirname(os.path.abspath(__file__))","aqui=%r"%C),'af','exec'),G)
pd,A,B,u=G['pd'],G['A'],G['B'],G['u']
V=pd.concat([A.assign(post=False),B.assign(post=True)]); V['sel']=V.p<=u
V[['id','fecha','temp','p','to','too','pts','q','u','post','sel']].to_pickle('arb.pkl'); print(V.groupby(['post','sel']).u.agg(['size','mean']),u)
