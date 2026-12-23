from com import *
for l in('nfl','mlb26'):
    d,R=carga(l); d=d[d.y.notna()&d.lo.notna()&d.lv.notna()&d.oo.notna()&d.vo.notna()]
    d['po']=(1/d.oo)/(1/d.oo+1/d.ou); d['pv']=(1/d.vo)/(1/d.vo+1/d.vu)
    for tp,g in d.groupby('tipo'):
        if len(g)<700 or 'Inter' in tp: continue
        dl=g.lv-g.lo; 
        s=g[(dl==0)]; dp=s.pv-s.po; ov=(s.y>s.lo)-s.po
        m=g[dl!=0]
        c1=np.polyfit(m.lv-m.lo,m.y-m.lo,1)[0] if len(m)>50 else np.nan; r1=np.corrcoef(m.lv-m.lo,m.y-m.lo)[0,1]**2 if len(m)>50 else np.nan
        c2=np.polyfit(dp,ov,1)[0] if dp.std()>0 else np.nan
        print(f'{l} {tp[:32]:32s} misma {len(s):6d} sd_dp {dp.std():.3f} pend {c2:5.2f} | mueve {len(m):6d} sd {dl.std():5.2f} pend {c1:5.2f} R2 {r1:.3f}')
