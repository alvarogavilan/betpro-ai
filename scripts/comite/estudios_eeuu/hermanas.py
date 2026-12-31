from comun import *
import glob,re,warnings; warnings.filterwarnings('ignore')
num=lambda s:0. if s.lower() in('pk','p') else float(s) if re.fullmatch(r'-?\d+(\.\d+)?',s) else np.nan
O=[]
for f in sorted(__import__('os').path.join(p,x) for p,_,fs in __import__('os').walk(AD+'sbr/ncaaf/cfb') for x in fs):
    y=re.search(r'football-(\d{4})',f)
    if not y: continue
    y=int(y.group(1)); t=open(f,encoding='latin1').read(); r=[[re.sub('<[^>]+>|&nbsp;','',c).strip() for c in re.findall(r'<td[^>]*>(.*?)</td>',x,re.S)] for x in re.findall(r'<tr[^>]*>(.*?)</tr>',t,re.S)]; r=[x for x in r if len(x)>=11 and x[0].isdigit()]
    for a,b in zip(r[::2],r[1::2]):
        d=int(a[0]); yy=y if d>=700 else y+1
        try: O.append((y,f'{yy}-{d//100:02d}-{d%100:02d}',a[3],b[3],num(a[8]),num(b[8]),num(a[9]),num(b[9]),num(a[10]),num(b[10])))
        except Exception: pass
s=pd.DataFrame(O,columns='y D a h pa ph ao bo ac bc'.split()); print('SBR',len(s))
for n,x,y_ in(('apertura','ao','bo'),('cierre','ac','bc')):
    T,H=s[[x,y_]].max(axis=1,skipna=False),s[[x,y_]].min(axis=1,skipna=False); ok=T.between(28,95)&(H>=0)&(H<60); I=(T-H)/2; u=pd.Series(pago((s.pa+s.ph-T).values.astype(float),np.full(len(s),1.909)),index=s.index); m=ok&(I<=7)
    print('H1 SBR',n,tx(inf(u[m],s.D)),'| medio punto peor',tx(inf(pd.Series(pago((s.pa+s.ph-T-.5).values.astype(float),np.full(len(s),1.909)))[m],s.D)),' '.join(f'{k}:{100*z.mean():+.0f}({len(z)})' for k,z in u[m].dropna().groupby(s.y))); print('   todos',tx(inf(u[ok],s.D)))
B=pd.read_pickle(AD+'mapa/base.pkl'); B=B[B.ph.notna()&B.to.notna()&B.sp.notna()].copy(); B['D']=(B.t-pd.Timedelta(hours=9)).dt.date.astype(str); q=np.where(B.qo.between(1.7,2.2),B.qo,1.909); B['u']=pago((B.ph+B.pa-B.to).values.astype(float),q); B['I']=(B.to-B.sp.abs())/2
for l in('nfl','ncaab','ncaaw','nba','wnba'):
    x=B[(B.liga==l)&(B.tipo.fillna(2)!=1)]; p=x.t.rank(pct=True); f=pd.Series(np.where(p<=.5,1,np.where(p<=.75,2,3)),index=x.index); c=x.I[f==1].quantile(.02); regla(f'H2 {l} I≤{c:.1f} → Más',x.I<=c,x.u,x.D,f,x.t.dt.year)
print(NV)
