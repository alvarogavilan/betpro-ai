"""Fases por deporte, coste y evaluación con z agrupada por día. El CIEGO solo se calcula para lo que pasa ENTRENO y ELEGIR."""
import polars as pl, math, glob, datetime as dt
from statistics import NormalDist
T='/tmp/claude-0/s/121186258727/scratchpad/polyola4'; P='/home/user/ag_datos/recorrido/poly/fotos'
INI=int(dt.datetime(2025,10,1,tzinfo=dt.timezone.utc).timestamp()); SAL='/home/user/ag_datos/ola4/polymarket'
def fases(E,por='dep',t='gi',k='kid'):
    """E: eventos únicos con columnas por,t,k -> k,fase (50/25/25 por deporte)"""
    return E.unique(k).sort(por,t,k).with_columns(u=(pl.int_range(pl.len())/pl.len()).over(por)).with_columns(fase=pl.when(pl.col('u')<.5).then(0).when(pl.col('u')<.75).then(1).otherwise(2).cast(pl.Int8)).select(k,'fase')
def coste(e,slip=.01,fee=.05): return e+slip+fee*e*(1-e)
def resumen(D,keys):
    """D: keys, fase, dia, ret -> n, dias, roi, z por día"""
    a=D.group_by(keys+['fase','dia']).agg(n=pl.len(),s=pl.col('ret').sum())
    b=a.group_by(keys+['fase']).agg(N=pl.col('n').sum(),G=pl.len(),R=pl.col('s').sum()/pl.col('n').sum())
    c=a.join(b,on=keys+['fase'],nulls_equal=True).with_columns(r=pl.col('s')-pl.col('n')*pl.col('R')).group_by(keys+['fase']).agg(v=(pl.col('r')**2).sum())
    b=b.join(c,on=keys+['fase'],nulls_equal=True).with_columns(z=pl.when(pl.col('G')>=5).then(pl.col('R')*pl.col('N')/(pl.col('v')*pl.col('G')/(pl.col('G')-1)).sqrt()).otherwise(0.0))
    return b.drop('v')
def examen(D,keys,nom,minE=100,minL=50,ver=15):
    """Devuelve tabla; imprime nº de reglas, las mejores y el CIEGO de las que pasan."""
    r=resumen(D.filter(pl.col('fase')<2),keys); e=r.filter(pl.col('fase')==0).drop('fase'); l=r.filter(pl.col('fase')==1).drop('fase')
    t=e.join(l,on=keys,suffix='_L',nulls_equal=True); ok=t.filter((pl.col('N')>=minE)&(pl.col('N_L')>=minL))
    pas=ok.filter((pl.col('R')>0)&(pl.col('z')>=1)&(pl.col('R_L')>0)&(pl.col('z_L')>=1))
    print(f'\n### {nom}: reglas con algún caso {t.height} · con muestra {ok.height} · pasan a CIEGO {pas.height} (azar ≈ {ok.height*.159**2:.1f})')
    if ok.height: print(f'   ROI medio de todas las reglas con muestra: ENTRENO {100*ok["R"].mean():+.1f} % · ELEGIR {100*ok["R_L"].mean():+.1f} %')
    ap=0
    if pas.height:
        c=resumen(D.filter(pl.col('fase')==2).join(pas.select(keys),on=keys,nulls_equal=True),keys).drop('fase')
        pas=pas.join(c,on=keys,how='left',suffix='_C',nulls_equal=True); corte=max(2,NormalDist().inv_cdf(1-.05/pas.height))
        pas=pas.with_columns(aprueba=(pl.col('N_C')>=100)&(pl.col('R_C')>=.03)&(pl.col('z_C')>=corte)).sort('z_C',descending=True,nulls_last=True); ap=pas['aprueba'].sum()
        print(f'   listón z en CIEGO {corte:.2f} · aprueban {ap}')
        for x in pas.head(ver).iter_rows(named=True):
            print('   ',' | '.join(str(x[k]) for k in keys),f"| ENT {x['N']} {100*x['R']:+.1f}% z{x['z']:.1f} | ELE {x['N_L']} {100*x['R_L']:+.1f}% z{x['z_L']:.1f} | CIEGO "+(f"{x['N_C']} {100*x['R_C']:+.1f}% z{x['z_C']:.1f}" if x['N_C'] else 'sin casos'),'APRUEBA' if x['aprueba'] else '')
        cc=pas.filter(pl.col('N_C')>0)
        if cc.height: print(f"   de las que pasan, CIEGO positivo {cc.filter(pl.col('R_C')>0).height} de {cc.height}; ROI CIEGO ponderado {100*(cc['R_C']*cc['N_C']).sum()/cc['N_C'].sum():+.1f} %")
    return ok,pas
