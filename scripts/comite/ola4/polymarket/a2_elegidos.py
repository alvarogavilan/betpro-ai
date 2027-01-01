"""A2: cada día 1 elige monederos con su pasado y cuenta, por mercado y foto, cuántos elegidos han entrado antes en cada lado."""
import polars as pl, glob, os, math
T='/tmp/claude-0/s/121186258727/scratchpad/polyola4'
M=pl.read_parquet(T+'/M.parquet',columns=['mid','dep','fam','gi'])
S=pl.concat([pl.read_parquet(f) for f in sorted(glob.glob(T+'/st/st_*.parquet'))]); print(S.shape)
CPS=[-360,-60,-10,30,60]; num=[c for c in S.columns if c not in('w','um','dep','fam')]
def crit(H,H90,k):
    a=H.group_by(k).agg(pl.col(num).sum()).filter(pl.col('n')>=30)
    a=a.filter(pl.col('mn')<.5*(pl.col('mn')+pl.col('tn')))
    roi=pl.col('sp')/pl.col('ss'); var=pl.max_horizontal(pl.col('sp2')-2*roi*pl.col('sps')+roi**2*pl.col('ss2'),1e-9)
    a=a.with_columns(roi=roi,z=pl.col('sp')/var.sqrt(),cm=pl.col('sc')/pl.col('nc'))
    def zc(d): return d.with_columns(cz=(pl.col('sc')/pl.col('nc'))/((pl.max_horizontal(pl.col('sc2')/pl.col('nc')-(pl.col('sc')/pl.col('nc'))**2,1e-6)/pl.col('nc')).sqrt()),cm=pl.col('sc')/pl.col('nc'))
    a=zc(a)
    b=zc(H90.group_by(k).agg(pl.col(num).sum()).filter((pl.col('nc')>=30)&(pl.col('mn')<.5*(pl.col('mn')+pl.col('tn')))))
    o=[]
    def ad(n,d): o.append(d.select(*k,crit=pl.lit(n)))
    ad('G1',a.filter((pl.col('roi')>=.05)&(pl.col('z')>=2))); ad('G2',a.filter((pl.col('n')>=100)&(pl.col('roi')>=.02)&(pl.col('z')>=3)))
    ad('V1',a.filter((pl.col('nc')>=30)&(pl.col('cm')>=.01)&(pl.col('cz')>=3))); ad('V2',a.filter((pl.col('nc')>=50)&(pl.col('cm')>=.02)&(pl.col('cz')>=4)))
    ad('GV',a.filter((pl.col('roi')>0)&(pl.col('z')>=1.5)&(pl.col('nc')>=30)&(pl.col('cz')>=3))); ad('R90',b.filter((pl.col('cm')>=.01)&(pl.col('cz')>=3)))
    ad('P',a.filter((pl.col('n')>=50)&(pl.col('roi')<=-.05)&(pl.col('z')<=-3)))
    return pl.concat(o)
sel=[];net=[]
for ym in range(2025*12+10,2026*12+13):
    H=S.filter(pl.col('um')<ym); H90=H.filter(pl.col('um')>=ym-3)
    A=crit(H,H90,['w','dep']).with_columns(fam=pl.lit('*')); B=crit(H,H90,['w','dep','fam']).select(A.columns)
    y=(ym-1)//12; mm=(ym-1)%12+1; f=f'{T}/st/sen_{y}-{mm:02d}.parquet'
    X=pl.concat([A,B]).with_columns(ym=pl.lit(ym)); sel.append(X)
    g=pl.read_parquet(f).join(M,on='mid')
    fe=pl.from_epoch('gi',time_unit='s').dt; g=g.filter((fe.year().cast(pl.Int32)*12+fe.month())==ym)
    j1=g.join(A.select('w','dep','crit'),on=['w','dep']).with_columns(amb=pl.lit('dep')); j2=g.join(B,on=['w','dep','fam']).with_columns(amb=pl.lit('fam'))
    J=pl.concat([j1.select('mid','lado','tf','crit','amb'),j2.select('mid','lado','tf','crit','amb')])
    for cp in CPS:
        net.append(J.filter(pl.col('tf')<=cp*60).group_by('mid','crit','amb').agg(n0=(pl.col('lado')==0).sum(),n1=(pl.col('lado')==1).sum()).with_columns(cp=pl.lit(cp,pl.Int16)))
    print(f'{y}-{mm:02d}',dict(A.group_by('crit').len().sort('crit').iter_rows()),dict(B.group_by('crit').len().sort('crit').iter_rows()),J.height,flush=True)
pl.concat(sel).write_parquet(T+'/sel.parquet'); N=pl.concat(net); N.write_parquet(T+'/net.parquet'); print(N.shape)
