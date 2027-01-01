"""A1-A4: contaminación prevista rara → Menos (fútbol, fútbol americano) / Más (béisbol universitario). El ciego solo se imprime si pasa las dos primeras fases (o con --ciego)."""
import sys,numpy as np,pandas as pd
O='/home/user/ag_datos/ola3_estudios_mundo/'; J=pd.read_pickle(O+'J.pkl'); HH=[36,42,48,54]
Z=[np.load(O+f'pm_{y}.npz') for y in range(2020,2027)]; R=np.concatenate([z['R'] for z in Z]); d=pd.to_datetime(np.concatenate([z['d'] for z in Z])); n=len(d)//4; R=R.reshape(n,4,-1); d=d[::4]
fila={x:i for i,x in enumerate(d)}; doy=d.dayofyear.values; an=d.year.values
t=J.t.dt.tz_localize(None); D=t.dt.normalize(); h=t.dt.hour+t.dt.minute/60
run=D-pd.to_timedelta(np.where(h<9,2,1),'D'); lead=np.where(h<9,48+h,24+h); k=np.abs(np.array(HH)[None]-lead[:,None]).argmin(1); i=run.map(fila)
J['ok']=i.notna(); J=J[J.ok].copy(); i=i[J.index].astype(int).values; k=k[J.index]; s=J.s.values
J['pm']=R[i,k,s]
def normal(i,k,s,cache={}):
    q=(i,k,s)
    dd=np.abs(doy-doy[i]); m=(np.minimum(dd,365-dd)<=20)&(an!=an[i]); return np.nanmedian(R[m,k,s])
J['nor']=[normal(a,b,c) for a,b,c in zip(i,k,s)]
m7=np.minimum(i+7,n-1); J['pm7']=R[m7,k,s]; J['raro']=J.pm/J.nor; J['raro7']=J.pm7/J.nor
J['uM']=np.where(J.pts<J.to,J.qu-1,np.where(J.pts>J.to,-1,0)); J.loc[J.qu.isna(),'uM']=np.nan; J['uO']=np.where(J.pts>J.to,J.qo-1,np.where(J.pts<J.to,-1,0)); J.loc[J.qo.isna(),'uO']=np.nan
J['dia']=t[J.index].dt.date; J['f']=np.where(J.dep=='beis_uni',np.where(J.t<'2025',0,np.where(J.t<'2026',1,2)),np.where(J.t<'2023',0,np.where(J.t<'2024-07-01',1,2)))
J.to_pickle(O+'JA.pkl')
def z(x):
    g=x.groupby(x.index).sum() if 0 else None
def res(x,c):
    x=x[x[c].notna()]; n=len(x)
    if n<2: return f'n {n}'
    g=(x[c]).groupby(x.dia).sum(); r=x[c].mean(); se=np.sqrt(((x[c]-r).groupby(x.dia).sum()**2).sum())/n; return f'n {n:4d} ROI {100*r:+6.1f} % z {r/se if se else 0:+.2f} · pts−línea {(x.pts-x.to).mean():+.2f}'
fut=J.dep.isin(['fut_eur','fut_otras']); usa=J.dep.isin(['nfl','ncaaf']); uni=J.dep=='beis_uni'
def sig(c,r,a,b=2): return (J[c]>=a)&(J[r]>=b)
V={'A1 fútbol ≥35 y ×2 → Menos':(fut&sig('pm','raro',35),'uM'),'A2 fútbol ≥55 y ×2 → Menos':(fut&sig('pm','raro',55),'uM'),'A3 NFL+NCAAF ≥35 y ×2 → Menos':(usa&sig('pm','raro',35),'uM'),'A4 béisbol uni ≥35 y ×2 → Más':(uni&sig('pm','raro',35),'uO')}
for nm,(m,c) in V.items():
    print(nm)
    F=[res(J[m&(J.f==f)],c) for f in (0,1,2)]; ps=[('z +' in x and float(x.split('z ')[1].split()[0])>1 and int(x.split()[1])>=30) for x in F]
    print('  ENTRENO',F[0]); print('  ELEGIR ',F[1]); print('  CIEGO  ',F[2] if (all(ps[:2]) or '--ciego' in sys.argv) else 'cerrado')
base={0:'ENTRENO',1:'ELEGIR'}
print('Base sin filtro:',*[f'{a} {res(J[(J.dep==a)&(J.f<2)],"uM")}' for a in J.dep.unique()],sep='\n  ')
print('Placebo 7 días después (fut, fases 1-2):',res(J[fut&(J.f<2)&(J.pm7>=35)&(J.raro7>=2)&~sig('pm','raro',35)],'uM'))
