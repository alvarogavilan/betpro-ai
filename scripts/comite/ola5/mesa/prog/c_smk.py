import gzip,json,glob,collections,re,numpy as np,pandas as pd
from datetime import datetime
ts=lambda s: datetime.fromisoformat(s.replace('Z','+00:00')).timestamp(); R='/home/user/ag_datos/ola5/mesa/smk/'
RES={}
for l in gzip.open(R+'resultados.jsonl.gz','rt'): r=json.loads(l); RES.setdefault(r['ev'],{}).update(r['res'])
U={}
for f in sorted(glob.glob(R+'fotos/*.gz')):
    for l in gzip.open(f,'rt'):
        r=json.loads(l); t,ini=ts(r['t']),ts(r['inicio']); q=RES.get(r['ev'],{})
        if t>ini-20: continue     # solo fotos ANTERIORES al inicio programado
        W=[m for m in r['merc'] if m.get('s')=='winner' and len(m['c'])==2]; pa=np.nan
        if W:
            c=W[0]['c']; x=[1/z['back'] if z.get('back') else np.nan for z in c]; pa=x[0]/(x[0]+x[1])
        for m in r['merc']:
            s=m['s']; g='ganador' if s=='winner' else 'marcador en sets' if s=='set-betting' else re.sub('handicap.*','hándicap',s) if s.startswith('set-1') else re.sub(r'-\d+\.5','',s)
            C=m['c']; im=[1/z['back'] if z.get('back') else np.nan for z in C]; tot=sum(im)
            for i,z in enumerate(C):
                y=q.get(z['id']); 
                if y not in('winner','loser'): continue
                b=z.get('back') or np.nan
                if len(C)==2 and C[1-i].get('lay'): L=C[1-i]['lay']; b=np.nanmax([b,L/(L-1)]) if L>1.001 else b
                U[(r['ev'],m['id'],z['id'])]=dict(d=r['inicio'][:10],ev=r['ev'],lig=r['comp'].split('/')[3],g=g,sel=('favorito ' if (pa>=.5)==(z['s'] in('3-0','3-1','3-2')) else 'otro ')+''.join(sorted(z['s'],reverse=True)) if s=='set-betting' else (z['s'] if z['s'] in('over','under') else 'j'+str(i)),b=b,f=im[i]/tot if tot==tot else np.nan,mg=tot-1,y=int(y=='winner'),pa=pa,s=s)
D=pd.DataFrame(U.values()); D=D[np.isfinite(D.b)]; D['r']=np.where(D.y==1,1+.98*(D.b-1),0)-1; D.to_pickle('/home/user/ag_datos/ola5/mesa/smk.pkl')
print('partidos',D.ev.nunique(),'con otros mercados',D[D.g!='ganador'].ev.nunique())
def t(x):
    for k,q in x:
        if len(q)<60: continue
        z=q.r.mean()/(q.groupby('ev').r.sum().std()*q.ev.nunique()**.5/len(q)); print(f'{str(k):58s} n {len(q):5d} margen {100*q.mg.median():4.1f}% cuota {q.b.median():5.2f} implícita {q.f.mean():.3f} real {q.y.mean():.3f} (z {(q.y-q.f).sum()/np.sqrt((q.f*(1-q.f)).sum()):+.1f}) ROI {100*q.r.mean():+6.1f}% z {z:+.1f}')
t(D[D.g!='ganador'].groupby(['g','sel']))
x=D[(D.g=='marcador en sets')].copy(); x['n']=x.sel.str[-3:]; t(x.groupby('n'))
x=D[D.g=='over-under']; t(x.groupby(['s','sel']))
