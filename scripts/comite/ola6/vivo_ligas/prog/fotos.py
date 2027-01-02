"""Fotos de Kalshi por partido y momento (sin calcular ganancias). Señal = reloj real de la última jugada del minuto 10/20/30 (máximo acumulado).
c1 = primera vela cerrada ≥30 s después (decidir); c2 = primera ≥90 s (comprar; como mucho 150 s); c3 = primera ≥210 s. Entre velas guardadas manda la última (solo se guardan si cambia algo).
→ dat/fotos_<liga>.parquet"""
import sys,gzip,json,glob,pickle,bisect,importlib.util,numpy as np,pandas as pd
D='/home/user/ag_datos/ola6/vivo_ligas/'; A='/home/user/ag_datos/'; sys.path.insert(0,D+'prog')
CF=dict(m=('basket_vivo/h_m.pkl','basket_vivo/k/bvivo__KXNCAAMBTOTAL_*.gz'),w=('basket_vivo/h_w.pkl','basket_vivo/k/bvivo__KXNCAAWBTOTAL_*.gz'),wn=('ola6/vivo_ligas/dat/h_wn.pkl','cruces/k/bvivo__KXWNBATOTAL_*.gz'))
for l in sys.argv[1:] or ('m','w','wn'):
    h,k=CF[l]; H=pd.read_pickle(A+h).drop_duplicates('id').set_index('id'); U=pickle.load(open(D+f'dat/un_{l}.pkl','rb')); O=[]; n=mal=0
    if l in 'mw': H=H[H.f.astype(str).str[:10]<='2026-12-14']   # reservado desde el 15/12/2026: ni se lee
    W={i:np.maximum.accumulate(np.nan_to_num(np.asarray(w,float),nan=0.)) for i,w in H.W.items()}
    for f in sorted(glob.glob(A+k)):
        for s in gzip.open(f,'rt'):
            r=json.loads(s); e=r['k'].rsplit('-',1)[0]; i=U.get(e)
            if i is None or i not in W or not r['m'] or not r['L'] or str(r['y']).lower() not in('yes','no','1.0000','0.0000'): continue
            y=str(r['y']).lower() in('yes','1.0000'); T=[x[0] for x in r['m']]; n+=1; mal+=(H.ph[i]+H.pa[i]>r['L'])!=y
            for m in (10,20,30):
                w=W[i][m-1]
                if w<1e9: continue
                row=dict(id=i,ev=e,m=m,w=w,L=float(r['L']),y=y); ok=False
                for c,(a) in (('1',30),('2',90),('3',210)):
                    t=-(-(w+a)//60)*60; j=bisect.bisect_right(T,t)-1
                    if j>=0 and T[j]>=t-7200: q=r['m'][j]; row['b'+c],row['a'+c]=q[1],q[2]; row['t'+c]=t; ok=ok or c=='1'
                j0,j1=bisect.bisect_right(T,row.get('t1',0)-600),bisect.bisect_right(T,row.get('t1',0)); row['v']=sum(x[3] or 0 for x in r['m'][j0:j1])
                if ok: O.append(row)
    F=pd.DataFrame(O); F.to_parquet(D+f'dat/fotos_{l}.parquet'); print(l,'líneas',n,'liquidación ≠ marcador',mal,'fotos',len(F),'partidos',F.id.nunique(),'último día',str(H.f.loc[F.id.unique()].max())[:10])
