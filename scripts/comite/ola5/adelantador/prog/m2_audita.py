# ¿Son basura las aperturas de ESPN BET 2025 también en la universidad? Diagnóstico; no elige reglas.
import io,contextlib,pandas as pd,numpy as np
src=open('/home/user/betpro-ai/scripts/comite/linea_rara/estudio.py').read().split("if __name__")[0]
with contextlib.redirect_stdout(io.StringIO()): exec(src)
U=u[u.cl.notna()].copy(); U['k']=U.ap-U.cl; U['e']=U.pts-U.cl
for (y,c),g_ in U.groupby(['y','casa']):
    if len(g_)>150: b=np.polyfit(g_.k,g_.e,1); se=(g_.e.std()/g_.k.std()/len(g_)**.5); print(y,c,len(g_),'peso de la apertura sobre el cierre',b[0].round(2),'±',round(se,2),'(0 = la apertura no aporta; 1 = mejor que el cierre)','desv',g_.k.std().round(2))
U['P']=-.1448-.4397*(U.ap-12.8)+.5422*U.x/5+1.3194*U.dv.fillna(0).clip(-20,20)/10; U['Pc']=-.1448-.4397*(U.cl-12.8)+.5422*U.x/5+1.3194*U.dv.fillna(0).clip(-20,20)/10
def ro(d,l,q): w=np.where(d.pts<d[l],q-1,np.where(d.pts>d[l],-1.,0)); return f'n {len(d)} {100*w.mean():+.1f}%'
A_={'raro':U.x<=-7.8,'contra':U.dv<=-10,'suma':(U.dv/10+U.x/7.8)<=-1}
for y,g_ in U.groupby('y'):
    print(y,'fórmula apertura',ro(g_[g_.P<=-1],'ap',g_.qu_[g_.P<=-1].fillna(1.87)),'| elegida y jugada al CIERRE (1,87)',ro(g_[g_.Pc<=-1],'cl',1.87),'| apertura con |cambio|<1',ro(g_[(g_.P<=-1)&(g_.k.abs()<1)],'ap',1.87),'| activos',{k:(ro(g_[v.loc[g_.index]],'ap',g_.qu_[v.loc[g_.index]].fillna(1.87)),'cierre',ro(g_[v.loc[g_.index]],'cl',1.87)) for k,v in A_.items()})
