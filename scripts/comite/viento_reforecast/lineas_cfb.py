"""Apertura y cierre SBR del universitario cruzados con ESPN por fecha y marcador. Uso: lineas_cfb.py <dir sbr ncaaf> <cfb/base.pkl> <salida.csv>"""
import sys,os,glob,re,numpy as np,pandas as pd
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','sobrerreaccion')); from datos import num,fechas,pares
R=[]
for f in sorted(glob.glob(sys.argv[1]+'/ncaa-football-20*')):
    y0=int(re.search(r'(\d{4})-',os.path.basename(f)).group(1))
    if y0>2019: continue
    x=pd.read_html(f)[0]; x.columns=[str(c) for c in x.iloc[0]]; x=x.iloc[1:]; x=x[x.Team!='Team'].reset_index(drop=True); x['fe']=fechas(x.Date,y0,False)
    for a,b in pares(x):
        g=dict(d=a.fe,pv=num(a.Final),pl=num(b.Final))
        for k,c in(('o','Open'),('c','Close')): u,w=num(a[c]),num(b[c]); m=max(u,w) if u==u and w==w else np.nan; g['to_'+k]=m if 28<=m<=95 else np.nan
        R.append(g)
S=pd.DataFrame(R).dropna(subset=['pv','pl']); S['d']=pd.to_datetime(S.d); B=pd.read_pickle(sys.argv[2])[['gid','t','ph','pa']]; B['d']=(pd.to_datetime(B.t,utc=True)-pd.Timedelta(hours=9)).dt.tz_localize(None).dt.normalize()
B['a'],B['b']=B[['ph','pa']].min(axis=1),B[['ph','pa']].max(axis=1); S['a'],S['b']=S[['pv','pl']].min(axis=1),S[['pv','pl']].max(axis=1); B=B[~B.duplicated(['d','a','b'],keep=False)]; S=S[~S.duplicated(['d','a','b'],keep=False)]
D=B.merge(S[['d','a','b','to_o','to_c']],on=['d','a','b']); D['id']=D.gid; D['pts']=D.a+D.b; D[['id','d','pts','to_o','to_c']].to_csv(sys.argv[3],index=False); print('SBR',len(S),'unidos',len(D),D[['to_o','to_c']].count().to_dict(),'movimiento >8:',int((D.to_c-D.to_o).abs().gt(8).sum()))
