"""Uso: estudio.py <base.pkl> [--ciego]"""
import sys,re,unicodedata,importlib.util,numpy as np,pandas as pd
s=importlib.util.spec_from_file_location('s',__file__.replace('altitud/estudio.py','fisico_otros/sedes.py')); S=importlib.util.module_from_spec(s); s.loader.exec_module(S); AL=S.ALTURA_ANDES
no=lambda t:re.sub(r'[^a-z0-9 ]','',unicodedata.normalize('NFD',str(t)).encode('ascii','ignore').decode().lower()).strip()
CI={'quito':2850,'la paz':3640,'el alto la paz':4090,'el alto':4090,'oruro':3735,'potosi':3970,'sucre':2810,'cochabamba':2560,'cusco':3400,'arequipa':2335,'huancayo':3250,'juliaca':3825,'cajamarca':2750,'ayacucho':2760,'tarma':3050,'ambato':2580,'riobamba':2750,'cuenca':2560,'loja':2060,'ibarra':2200,'bogota':2640,'bogota dc':2640,'tunja':2780,'pasto':2530,'manizales':2150,'medellin':1500,'envigado':1600,'rionegro':2130,'itagui':1550,'pereira':1410,'armenia':1480,'ibague':1250,'cali':1000,'palmira':1000,'bucaramanga':960,'tarija':1850,'mexico city':2240,'ciudad de mexico':2240,'mexico':2240,'toluca':2660,'pachuca':2400,'puebla':2135,'leon':1815,'aguascalientes':1880,'queretaro':1820,'san luis potosi':1860,'guadalajara':1560,'zapopan':1560,'ciudad juarez':1130,'torreon':1120,'monterrey':540,'huanuco':1900,'moquegua':1410,'chongoyape':200,'calama':2260,'merida':1600,'san cristobal':820,'caracas':900,'santiago':550,'belo horizonte':850,'curitiba':930,'sao paulo':760,'santa cruz':416,'cordoba':400,'mendoza':750,'goiania':750,'brasilia':1100}
FI={'guayaquil city fc':10,'utc':2750,'utc cajamarca':2750,'ayacucho fc':2760,'ayacucho':2760,'barcelona sc':10,'barcelona':10,'emelec':10,'guayaquil city':10,'orense':10,'delfin':10,'manta':10,'universidad catolica':None,'libertad':None,'san jose':None,'universitario':None,'cali':None,'lima':None}
B=pd.read_pickle(sys.argv[1]); L=['bol.1','per.1','ecu.1','col.1','mex.1','conmebol.libertadores','conmebol.sudamericana']; X=B[B.liga.isin(L)&~B.neu].copy().sort_values('t'); X['ci']=X.ciu.map(no); X['ac']=X.ci.map(CI)
cs=X[X.liga.isin(L[:5])].groupby('h').ac.agg(lambda v:v.fillna(50).median()); nm=pd.concat([X[['h','hn']].set_axis(['i','n'],axis=1),X[['a','an']].set_axis(['i','n'],axis=1)]).drop_duplicates('i').set_index('i').n.map(no)
c2=X.groupby('h').ac.agg(lambda v:v.fillna(50).median()); T={}
for i,n in nm.items():
    f=FI.get(n); k=[AL[x] for x in sorted(AL,key=len,reverse=True) if len(x)>4 and x not in('universidad catolica','libertad','san jose','universitario','barcelona','santa cruz') and re.search(rf'\b{x}\b',n)]
    T[i]=f if f is not None else cs.get(i) if i in cs.index and cs[i]>=1000 else k[0] if k and i in cs.index else cs.get(i,c2.get(i,300))
# el campo: en liga y copa, el habitual del local
X['hl'],X['hv']=X.h.map(T),X.a.map(T).fillna(300); X['D']=X.hl-X.hv; alto=pd.Series(T).sort_values(ascending=False); print('equipos',len(T),'altos',[(nm[i],int(v)) for i,v in alto.items() if v>=2000]); print('ligas altas y ciudad distinta',X[(X.ac.fillna(50)-X.hl).abs()>1200].groupby(['hn','ciu']).size().sort_values(ascending=False).head(15).to_dict())
g=X.ph-X.pa; z=(g+X.sp).values; q=lambda c:X[c].fillna(1.87).clip(1.01,30).values
def cu(p,q): p=np.asarray(p,float); return np.where(np.isnan(p),np.nan,np.where(p>=.5,q-1,np.where(p==.25,(q-1)/2,np.where(p==0,0,np.where(p==-.25,-.5,-1)))))
ok=X.mh.between(1.02,40); X['ML']=np.where(ok&X.ph.notna(),np.where(g>0,X.mh-1,-1.),np.nan); X['HA']=np.where(X.qh.between(1.3,3.2)|X.qh.isna(),cu(z,q('qh')),np.nan); t=(X.ph+X.pa-X.to).values; X['Mas']=cu(t,q('qo')); X['Men']=cu(-t,q('qu')); X['f']=np.where(X.t<'2024-07-01',1,np.where(X.t<'2025-07-01',2,3))
im=1/X.mh+1/X.mx+1/X.ma; X['p']=1/X.mh/im
def tx(u): u=u.dropna(); n=len(u); return f'n {n:4d} ROI {u.mean()*100:+5.1f}% z {u.mean()/(u.std()/n**.5):+.2f}' if n>9 else f'n {n}'
CIE='--ciego' in sys.argv; V=X if CIE else X[X.f<3]
for n,k,ms in(('SUBE D ≥ 2.000',X.D>=2000,('ML','HA','Mas','Men')),('SUBE D ≥ 3.000',X.D>=3000,('ML','HA')),('BAJA: visitante de altura, D ≤ −2.000',(X.D<=-2000),('ML','HA','Mas','Men'))):
    print('\n###',n,'partidos',k.sum())
    for m in ms: print(f'  {m:4s}','| '.join(f'fase {f}: {tx(X[k&(X.f==f)][m])} ' for f in((1,2,3) if CIE else(1,2))),'| 1+2',tx(X[k&(X.f<3)][m]),*(['| TODO',tx(X[k][m])] if CIE else []))
    y=V[k.reindex(V.index)]; print('   gana el local',round((y.ph>y.pa).mean()*100,1),'% · la cuota decía',round(y.p.mean()*100,1),'% | por liga (hándicap)',{l:tx(w.HA) for l,w in y.groupby('liga')})
print('\ncontrol, todos:',{m:tx(V[m]) for m in('ML','HA','Mas','Men')})
