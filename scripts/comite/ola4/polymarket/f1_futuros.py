"""F1: D3 (suma de candidatos) y D4 (saltos en ≤ 6 h) en futuros deportivos de Polymarket, con operaciones reales por hora. Error agrupado por evento."""
import polars as pl,glob,sys; sys.path.insert(0,'/home/user/ag_datos/ola4/polymarket'); from comun4 import *
M=pl.read_parquet(P+'/mercados.parquet').filter(~pl.col('partido')).select('mid','ev','dep','t','q','r0','r1','neg','fin','v')
H=pl.concat([pl.read_parquet(f) for f in glob.glob(T+'/op/fut_*.parquet')]).unique(['mid','h']).join(M.select('mid','ev','dep','r0','r1','fin'),on='mid').sort('mid','h'); print('futuros con operaciones desde oct-2025:',H['mid'].n_unique(),'mercados ·',H['ev'].n_unique(),'eventos · horas',H.height)
H=H.with_columns(pl.col('h').cast(pl.Int64)); B=H.select('mid',hb='h',pb='p').sort('hb')
J=H.sort('h').with_columns(h6=pl.col('h')-6).join_asof(B,left_on='h6',right_on='hb',by='mid',strategy='backward').with_columns(sal=pl.col('p')/pl.col('pb')).filter(pl.col('pb').is_not_null()&pl.col('p').is_between(.03,.97))
# entrada: primera operación real de ese lado en una hora posterior (≤ 24 h); salida a 24 h: primera venta real
Ba=H.filter(pl.col('a').is_not_null()).select('mid',ha='h',ea='a').sort('ha'); Bb=H.filter(pl.col('b').is_not_null()).select('mid',hv='h',eb='b').sort('hv'); R=[]
fe=H.group_by('ev').agg(pl.col('fin').first(),pl.col('dep').first()).with_columns(g=pl.lit('x')); fa=fases(fe,'g','fin','ev')
for u in(1.1,1.2,1.4):
    for d in('sube','baja'):
        c=(pl.col('sal')>=u) if d=='sube' else (pl.col('sal')<=1/u); s=J.filter(c).sort('mid','h').unique('mid',keep='first').with_columns(h1=pl.col('h')+1).sort('h1')
        for l in('compra Sí','compra No'):
            b1,k,e,v=(Ba,'ha','ea',Bb) if l=='compra Sí' else (Bb,'hv','eb',Ba)
            x=s.join_asof(b1,left_on='h1',right_on=k,by='mid',strategy='forward',tolerance=24).filter(pl.col(e).is_between(.05,.95)).with_columns(c=coste(pl.col(e)),pago=pl.col('r0' if l=='compra Sí' else 'r1'),h2=pl.col(k).cast(pl.Int64)+24)
            k2,e2=('hv','eb') if l=='compra Sí' else ('ha','ea'); v=v.rename({k2:'hs',e2:'es'})
            x=x.drop([z for z in('hs','es') if z in x.columns]).sort('h2').join_asof(v,left_on='h2',right_on='hs',by='mid',strategy='forward',tolerance=48).with_columns(ven=1-pl.col('es'))
            R.append(x.with_columns(ret=pl.col('pago')/pl.col('c')-1).select('dep','ev','mid','ret',regla=pl.lit(f'{d} ×{u}'),lado=pl.lit(l),salida=pl.lit('final')))
            R.append(x.filter(pl.col('ven').is_not_null()).with_columns(ret=(pl.col('ven')-.01-.05*pl.col('ven')*(1-pl.col('ven')))/pl.col('c')-1).select('dep','ev','mid','ret',regla=pl.lit(f'{d} ×{u}'),lado=pl.lit(l),salida=pl.lit('a 24 h')))
D=pl.concat(R).join(fa,on='ev').with_columns(dia='ev'); ok,pas=examen(pl.concat([D,D.with_columns(dep=pl.lit('TODOS'))]),['dep','regla','lado','salida'],'D4 · futuro que salta en ≤ 6 h')
pl.Config.set_tbl_rows(60); pl.Config.set_tbl_cols(20); pl.Config.set_tbl_width_chars(180); print(ok.filter(pl.col('dep')=='TODOS').sort('regla','lado','salida'))
# D3
N=M.filter(pl.col('neg')).group_by('ev').agg(n=pl.len(),g=pl.col('r0').sum()).filter((pl.col('g')==1)&pl.col('n').is_between(3,40)); X=H.join(N,on='ev').with_columns(d=pl.col('h')//24)
Y=X.filter(pl.col('a').is_not_null()).group_by('ev','d','mid').agg(pl.col('a').last(),pl.col('n').first(),pl.col('r0').first()).group_by('ev','d').agg(k=pl.len(),n=pl.col('n').first(),s=coste(pl.col('a')).sum(),g=pl.col('r0').sum()); Z=Y.filter(pl.col('k')==pl.col('n'))
print(f'\nD3 · comprar a TODOS los candidatos el mismo día (todos con compra real ese día): {Z.height} días-evento, {Z["ev"].n_unique()} eventos; suma media con costes {Z["s"].mean():.3f}; cuestan < 1: {Z.filter(pl.col("s")<1).height} en {Z.filter(pl.col("s")<1)["ev"].n_unique()} eventos')
print(Z.filter(pl.col('s')<1).sort('s').head(12).join(M.unique('ev').select('ev','t'),on='ev'))
