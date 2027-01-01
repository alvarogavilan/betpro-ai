"""Efecto físico (sin cuotas) en Triple-A, Liga Mexicana y ligas de invierno 2021-26: carreras del partido frente a lo normal en ese campo y mes,
según viento raro hacia fuera (parte oficial; sirve para saber si hay efecto, no para apostar) y temperatura rara."""
import pandas as pd, numpy as np, gzip, json, re
D='/home/user/ag_datos/ola3_poco_vigilado/'
def carga():
    d=pd.DataFrame(map(json.loads,gzip.open(D+'pocovig__beisbol.jsonl.gz','rt'))).drop_duplicates('pk')
    d['y']=d.f.str[:4].astype(int); d['mes']=d.f.str[5:7].astype(int); d['tot']=d.rh+d.ra; d['tmp']=pd.to_numeric(d.tmp,errors='coerce')
    d.loc[(d.tmp<25)|(d.tmp>118),'tmp']=np.nan
    v=d.vi.fillna('').str.extract(r'(\d+) mph,? ?(.*)'); d['mph']=pd.to_numeric(v[0],errors='coerce'); dr=v[1].fillna('')
    c=np.select([dr.str.contains('Out To CF'),dr.str.contains('Out To'),dr.str.contains('In From CF'),dr.str.contains('In From')],[1,.7,-1,-.7],0.)
    d['fuera']=np.where(d.techo.eq('Dome')|d.cond.isin(['Dome','Roof Closed']),np.nan,d.mph*c)
    return d[(d.inn>=8)&d.tipo.isin(['R','F','D','L','W','P'])]
if __name__=='__main__':
    d=carga()
    for q in('tot','fuera','tmp'):     # normal = mismo campo y mes, sin el propio partido
        g=d.groupby(['sid','mes'])[q]; n=g.transform('count'); s=g.transform('sum'); d[q+'_n']=np.where(n>=12,(s-d[q])/(n-1),np.nan); d[q+'_r']=d[q]-d[q+'_n']
    for sp,nom in((11,'Triple-A'),(23,'Liga Mexicana'),(17,'Ligas de invierno')):
        x=d[(d.sp==sp)&d.tot_r.notna()]; print('\n',nom,len(x),'carreras',round(x.tot.mean(),2),'con viento',x.fuera.notna().mean().round(2),'viento medio',x.mph.mean().round(1))
        for q,cs in(('fuera_r',[(-99,-10),(-10,-6),(-6,6),(6,10),(10,99)]),('tmp_r',[(-99,-14),(-14,-7),(-7,7),(7,14),(14,99)])):
            for a,b in cs:
                z=x[(x[q]>a)&(x[q]<=b)]; 
                if len(z)>20: print(f'  {q} {a}..{b}: n {len(z)} carreras frente a lo normal {z.tot_r.mean():+.2f} z {z.tot_r.mean()/(z.tot_r.std()/len(z)**.5):+.1f}')
    k=d[d.sp!=11].groupby(['sp','sn']).agg(n=('tot','size'),tot=('tot','mean'),mph=('mph','mean'),tmp=('tmp','mean')).query('n>=100').sort_values('tot',ascending=False); print(k.round(1).head(12).to_string()); print(k.round(1).tail(6).to_string())
