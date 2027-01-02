"""Las tres ligas: previsiones pn (marcador) y pf (marcador + ritmo, puntería, faltas, trío) en los minutos 10, 20 y 30. Sin mirar precios salvo la línea PREVIA de Kalshi donde no hay otra.
→ dat/pred_<liga>.parquet"""
import sys,glob,re,gzip,json,pickle,numpy as np,pandas as pd,warnings; warnings.filterwarnings('ignore')
sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/nba_estructural'); from arbitros import tendencias
A='/home/user/ag_datos/'; D=A+'ola6/vivo_ligas/'; ST=['fga','fgm','tpa','tpm','fta','ftm','ore','dre','tov','pf','pts']
def mediana(L,mid):
    o=np.argsort(L); L,mid=L[o],mid[o]; i=np.flatnonzero((mid[:-1]>=50)&(mid[1:]<50))
    if len(i): i=i[0]; return L[i]+(mid[i]-50)/(mid[i]-mid[i+1])*(L[i+1]-L[i])
    j=np.argmin(abs(mid-50)); return L[j]+(mid[j]-50)/3. if abs(mid[j]-50)<=12 else np.nan
def num(x):
    try: return float(x)
    except Exception: return np.nan
LG=dict(m=dict(npz=sorted(glob.glob(A+'basket_vivo/t2/m20*.npz')),h=A+'basket_vivo/h_m.pkl',k=A+'basket_vivo/k/bvivo__KXNCAAMBTOTAL_*.gz',un='un_m',ult=2025,mit=True),
 w=dict(npz=sorted(glob.glob(D+'npz_w/w20*.npz'))+sorted(glob.glob(A+'basket_vivo/t2/w20*.npz')),h=A+'basket_vivo/h_w.pkl',k=A+'basket_vivo/k/bvivo__KXNCAAWBTOTAL_*.gz',un='un_w',ult=2025,mit=False),
 wn=dict(npz=sorted(glob.glob(D+'npz_wn/w20*.npz')),h=D+'dat/h_wn.pkl',k=A+'cruces/k/bvivo__KXWNBATOTAL_*.gz',un='un_wn',ult=2025,mit=False))
def info(l):
    """id, fecha, to, sp, ofic_s, fta, fou"""
    if l=='m':
        N=pd.read_pickle(A+'ncaab_lineas.pkl'); N=N.rename(columns={'fouls':'fou'})[['id','fecha','to','sp','ofic_s','fta','fou']]
    elif l=='wn':
        b=pd.read_pickle(A+'basket/base.pkl')['wnba']; b['fta']=b.fta_h+b.fta_a; b['fou']=b.fou_h+b.fou_a; b['ofic_s']=b.refs.map(lambda r:'|'.join(sorted(set(r))) if isinstance(r,list) else ''); N=b[['id','fecha','to','sp','ofic_s','fta','fou']]
    else:
        P=[]
        for f in sorted(glob.glob(A+'mapa/us/nbaest__espn_ncaaw_*.gz')):
            for s in gzip.open(f,'rt'):
                r=json.loads(s); b=r.get('box') or {}; h,a=b.get('home') or {},b.get('away') or {}; q=lambda x:num(str(x.get('freeThrowsMade-freeThrowsAttempted')).split('-')[-1])
                if r.get('fecha'): P.append((r['id'],pd.Timestamp(r['fecha']).tz_convert('America/New_York').tz_localize(None).normalize(),'|'.join(sorted({o['n'] for o in r.get('ofic') or [] if o.get('n')})),q(h)+q(a),num(h.get('fouls'))+num(a.get('fouls'))))
        N=pd.DataFrame(P,columns=['id','fecha','ofic_s','fta','fou']).drop_duplicates('id'); w=pd.read_pickle('/home/user/datos_bh/ncaaw.pkl')[['id','to','sp']].drop_duplicates('id'); N=N.merge(w,on='id',how='left')
    N['id']=N.id.astype(int); N['fecha']=pd.to_datetime(N.fecha); N=N.drop_duplicates('id').sort_values(['fecha','id']).reset_index(drop=True)
    di=N.groupby('fecha')[['fta','fou']].agg(['sum','count']).rolling('120D',closed='left').sum()
    for c in ('fta','fou'): N['r_'+c]=N[c]-N.fecha.map(di[(c,'sum')]/di[(c,'count')].where(di[(c,'count')]>100))
    t=tendencias(N,['r_fta','r_fou']); N=pd.concat([N,t],axis=1); N.loc[~(N.r_fta_nmin>=15),['r_fta_rec','r_fou_rec']]=np.nan; return N[['id','to','sp','r_fta_rec','r_fou_rec']]
def previa(l):
    """total mediano de Kalshi en la última vela cerrada ≥ 60 s antes de la primera jugada"""
    U=pickle.load(open(D+f'dat/{LG[l]["un"]}.pkl','rb')); H=pd.read_pickle(LG[l]['h']).drop_duplicates('id').set_index('id'); E={}
    for f in glob.glob(LG[l]['k']):
        for s in gzip.open(f,'rt'):
            r=json.loads(s); e=r['k'].rsplit('-',1)[0]
            if e in U and r['m'] and r['L']:
                v=[x for x in r['m'] if x[0]<=H.ini[U[e]]-60]
                if v and v[-1][1] is not None and v[-1][2] is not None and v[-1][2]-v[-1][1]<=12: E.setdefault(U[e],[]).append((r['L'],(v[-1][1]+v[-1][2])/2))
    return {i:mediana(np.array([a[0] for a in x],float),np.array([a[1] for a in x],float)) for i,x in E.items()}
NA=['tier','am','am3','am6','am10','am15','am20','am25','asp','fvm','adm']
CA=['rit','s3','s2','sL','d_tpa','d_fta','d_tov','d_ore','d_pf','d_q','bon','d_upos','tf','tu']
def ridge(d,F,y,w,l=30.):
    X=d[F].values.astype(float); mu,sd=X.mean(0),X.std(0)+1e-9; X=(X-mu)/sd; m=np.average(y,weights=w); xm=np.average(X,axis=0,weights=w); Xc=X-xm; b=np.linalg.solve((Xc*w[:,None]).T@Xc+l*np.eye(len(F)),(Xc*w[:,None]).T@(y-m)); return dict(F=F,mu=mu,sd=sd,xm=xm,b=b,m=m)
pr=lambda M,d:M['m']+((d[M['F']].values.astype(float)-M['mu'])/M['sd']-M['xm'])@M['b']
def go(l):
    c=LG[l]; B=[]
    for f in c['npz']:
        z=np.load(f); X,M=z['X'].astype(float),z['M'].astype(float); y=int(re.search(r'(\d{4})\.npz',f)[1]); base=dict(id=z['ids'].astype(int),f=pd.to_datetime(z['f']),ses=y,nj=z['n'])
        for k in (10,20,30):
            d=pd.DataFrame(dict(base,m=k)); S=X[:,k]; ini=(20 if k>20 else 0) if c['mit'] else k-10; Q=X[:,ini]; U5=X[:,k-5]
            for i,s in enumerate(ST): d[s]=S[:,:,i].sum(1)
            d['u']=(S-U5)[:,:,[0]].sum((1,2))-(S-U5)[:,:,[6]].sum((1,2))+(S-U5)[:,:,[8]].sum((1,2))+.44*(S-U5)[:,:,[4]].sum((1,2)); q=(S-Q)[:,:,9]; d['q']=q.sum(1); d['bon']=(q>=(7 if c['mit'] else 5)).sum(1)
            d['pt']=M[:,k].sum(1); d['mar']=M[:,k,0]-M[:,k,1]; d['fin40']=M[:,40].sum(1); d['ptsT']=X[:,40,:,10].sum(1); B.append(d)
    T=pd.concat(B).drop_duplicates(['id','m']); H=pd.read_pickle(c['h']).drop_duplicates('id').set_index('id'); N=info(l); T=T.merge(N,on='id',how='left')
    pk=previa(l); T['kp']=T.id.map(pk); q=T.to.notna()&T.kp.notna()&(T.m==10); print(f'\n==== {l}: línea previa de casa − Kalshi: n {q.sum()} media {(T.to-T.kp)[q].mean():+.2f} desv {(T.to-T.kp)[q].std():.2f}'); T['deK']=T.to.isna()&T.kp.notna(); T['to']=T.to.fillna(T.kp); T['sp']=T.sp.fillna(0)
    fin=H.ph+H.pa; fp=pd.Series(dtype=float)   # final con prórroga: de ESPN; en temporadas de ajuste, de las actas
    if l=='m': g=pd.read_pickle(A+'ncaab_lineas.pkl')
    elif l=='w': g=pd.read_pickle('/home/user/datos_bh/ncaaw.pkl')
    else: g=pd.read_pickle(A+'basket/base.pkl')['wnba']
    g=dict(zip(g.id.astype(int),pd.to_numeric(g.ph,errors='coerce')+pd.to_numeric(g.pa,errors='coerce'))); T['fin']=T.id.map(fin).fillna(T.id.map(g)); T['ok']=(T.nj>150)&(T.tov>0)&(T.fga>5)&((T.pts-T.pt).abs()<=3)&(T.fin>=T.fin40-1)&T.fin.notna()
    T['w']=[np.asarray(H.W[i],float)[k-1] if i in H.index else np.nan for i,k in zip(T.id,T.m)]
    T['pos']=T.fga-T.ore+T.tov+.44*T.fta; T['am']=T.mar.abs(); T['asp']=T.sp.abs(); T=T.sort_values(['f','id']).reset_index(drop=True); O=[]
    for m,g in T.groupby('m'):
        k=g[g.ok].groupby('f')[['tpm','tpa','fgm','fga','ftm','fta','pos','tov','ore','pf','q','u']].sum(); k['n']=g[g.ok].groupby('f').size(); k['to']=g[g.ok&g.to.notna()].groupby('f').to.sum(); k['nto']=g[g.ok&g.to.notna()].groupby('f').size(); r=k.fillna(0).rolling('365D' if l!='wn' else '500D',closed='left').sum(); r[r.n<(100 if l=='wn' else 400)]=np.nan
        o=pd.DataFrame({'p3':r.tpm/r.tpa,'p2':(r.fgm-r.tpm)/(r.fga-r.tpa),'pl':r.ftm/r.fta,'m_to':r.to/r.nto,**{'m_'+c_:r[c_]/r.n for c_ in ('tpa','fta','pos','tov','ore','pf','q','u')}}); o['m']=m; O.append(o.reset_index())
    T=T.merge(pd.concat(O),on=['m','f'],how='left')
    T['s3']=3*(T.tpm-T.p3*T.tpa); T['s2']=2*(T.fgm-T.tpm-T.p2*(T.fga-T.tpa)); T['sL']=T.ftm-T.pl*T.fta; T['rit']=T.pos-T.m_pos*(T.to/T.m_to)**.6
    for c_ in ('tpa','fta','tov','ore','pf','q'): T['d_'+c_]=T[c_]-T['m_'+c_]
    T['d_upos']=T.u-T.m_u; e0=T.ses<=c['ult']; T['tf']=T.r_fta_rec.fillna(T.r_fta_rec[e0].mean()); T['tu']=T.r_fou_rec.fillna(T.r_fou_rec[e0].mean()); T['con_trio']=T.r_fta_rec.notna()
    T['to_f']=T.to*(40-T.m)/40; T['rem']=T.fin-T.pt; T['z']=T.rem-T.to_f; T['dp']=T.pt-T.to*T.m/40; T['tier']=T.to-T.m_to; T['adm']=(T.mar+T.sp*T.m/40).abs(); T['fvm']=np.where(T.sp<0,T.mar,-T.mar)
    for a in (3,6,10,15,20,25): T[f'am{a}']=(T.am-a).clip(lower=0)
    F=['dp']+NA; FU=NA+CA; T=T[T.ok&T.to.notna()&T.rit.notna()&T.s3.notna()&(T.dp.abs()<60)&(T.rem>=0)].copy(); OUT=[]; CUT={}
    for m in (10,20,30):
        g=T[T.m==m].copy(); e=g[g.ses<=c['ult']]; w=lambda d:.93**(c['ult']-d.ses.values.astype(float)); MO={}
        for nm,f in (('pn',F),('pf',FU)):
            MO[nm]=ridge(e,f,e.z.clip(-45,45).values,w(e)); g[nm]=pr(MO[nm],g)
            for s in e.ses.unique(): t=e[e.ses!=s]; g.loc[g.ses==s,nm]=pr(ridge(t,f,t.z.clip(-45,45).values,w(t)),g[g.ses==s])
        g['E']=g.pf-g.pn; e=g[g.ses<=c['ult']]; r=g[g.ses>c['ult']]; CUT[m]=(float(e.E.quantile(.1)),float(e.E.quantile(.9))); z_=lambda d:(d.rit/e.rit.std()+d.d_pf/e.d_pf.std()); g['ap']=z_(g); CUT[('ap',m)]=(float(z_(e).quantile(.1)),float(z_(e).quantile(.9)))
        M=MO['pf']; u={a:round(float(b/s),2) for a,b,s in zip(M['F'],M['b'],M['sd'])}; sl=np.polyfit(e.E,e.z-e.pn,1)[0]; sr=np.polyfit(r.E,r.z-r.pn,1)[0]
        print(f"min {m}: ajuste {len(e)} partidos ({e.ses.min()}-{e.ses.max()}), temporada con precio {len(r)} · error marcador {((e.z-e.pn)**2).mean()**.5:.2f} todo {((e.z-e.pf)**2).mean()**.5:.2f} | después {((r.z-r.pn)**2).mean()**.5:.2f} / {((r.z-r.pf)**2).mean()**.5:.2f} · desv E {e.E.std():.2f} corte {CUT[m][0]:.2f}/{CUT[m][1]:.2f} · pendiente E sin precio: {sl:.2f} / después {sr:.2f}"); print('    por unidad',{a:u[a] for a in ('rit','d_fta','d_pf','d_q','bon','s3','s2','tf','tu')}); OUT.append(g); CUT[('mod',m)]=MO
    P=pd.concat(OUT); P.to_parquet(D+f'dat/pred_{l}.parquet'); pickle.dump(CUT,open(D+f'dat/cut_{l}.pkl','wb')); r=P[P.ses>c['ult']]; print('con trío en la temporada con precio',r.con_trio.mean().round(2),'previa de Kalshi',r.deK.mean().round(2))
for l in sys.argv[1:] or ('m','w','wn'): go(l)
