"""Une estados, línea previa, trío y variables causales (todo con días anteriores). → dat/T.parquet"""
import pandas as pd,numpy as np,glob,sys
sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/nba_estructural'); from arbitros import tendencias
D='/home/user/ag_datos/ola6/nba_directo/dat/'
B=pd.read_pickle('/home/user/ag_datos/basket/base.pkl')['nba']; B['id']=B.id.astype(int); B=B[B.tipo.isin([2,3,5])].sort_values(['fecha','id']).drop_duplicates('id')
T=pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(D+'est_*.parquet'))]); T['f']=pd.to_datetime(T.f)
# último estado completo por partido para tiros libres y faltas de todo el partido (de las jugadas: M4 no vale) → del jugada a jugada
E=[]
for f in sorted(glob.glob(D+'e20*.parquet')):
    e=pd.read_parquet(f,columns=['id','per','fta','pf']); E.append(e.groupby('id')[['fta','pf']].sum().reset_index())
E=pd.concat(E).rename(columns={'fta':'ftaT','pf':'pfT'})
# partidos posteriores a la base (15-21/12/2026): línea de ESPN y árbitros no disponibles allí
fal=T[~T.id.isin(B.id)].drop_duplicates('id'); print('partidos sin base',len(fal),fal.f.min(),fal.f.max())
B=B.merge(E,on='id',how='left'); B['fta']=(B.fta_h+B.fta_a).fillna(B.ftaT); B['fou']=(B.fou_h+B.fou_a).fillna(B.pfT)
di=B.groupby('fecha')[['fta','fou']].agg(['sum','count']).rolling('120D',closed='left').sum()
for c in ('fta','fou'): B['r_'+c]=B[c]-B.fecha.map(di[(c,'sum')]/di[(c,'count')].where(di[(c,'count')]>100))
B['ofic_s']=B.refs.map(lambda r:'|'.join(sorted(set(r))) if isinstance(r,list) else ''); t=tendencias(B,['r_fta','r_fou']); B=pd.concat([B,t],axis=1); B.loc[B.r_fta_nmin<15,['r_fta_rec','r_fou_rec']]=np.nan
T=T.merge(B[['id','to','sp','r_fta_rec','r_fou_rec','tipo']],on='id',how='left')
for c in ['fga','fgm','tpa','tpm','fta','ftm','ore','tov','pf','q']: T[c]=T[c+'0']+T[c+'1']
T['pos']=T.fga-T.ore+T.tov+.44*T.fta; T['pts']=T.sh+T.sa; T['fin']=T.fh+T.fa; T['rem']=T.fin-T.pts; T['mar']=(T.sh-T.sa); T['am']=T.mar.abs(); T['asp']=T.sp.abs()
T['bon']=(T.q0>=5).astype(int)+(T.q1>=5).astype(int); T['upos']=T.u_fga-T.u_ore+T.u_tov+.44*T.u_fta
# normales: media de los 365 días anteriores en ese mismo momento
T=T.sort_values(['f','id']).reset_index(drop=True); fr=T.el/2880; T['ok']=(T.nj>300)&(T.tov>0)
for c in ('pos','tpa','fta','tov','ore','pf','upos'): T[c+'r']=T[c]/T.el if c!='upos' else T[c]/360
P=[]
for m,g in T.groupby('m'):
    g=g[g.ok]; k=g.groupby('f')[['tpm','tpa','fgm','fga','ftm','fta','posr','tpar','ftar','tovr','orer','pfr','uposr','q','nst','ast','to','pts','el']].sum(); k['n']=g.groupby('f').size(); k['nto']=g[g.to.notna()].groupby('f').size(); r=k.rolling('365D',closed='left').sum(); r.loc[r.n<400]=np.nan; r=r.bfill(limit=None) if False else r
    o=pd.DataFrame({'p3':r.tpm/r.tpa,'p2':(r.fgm-r.tpm)/(r.fga-r.tpa),'pl':r.ftm/r.fta,**{'m_'+c:r[c]/r.n for c in ('posr','tpar','ftar','tovr','orer','pfr','uposr','q','nst','ast')},'m_to':r.to/r.nto,'m_ptr':r.pts/r.el}); o['m']=m; P.append(o.reset_index())
T=T.merge(pd.concat(P),on=['m','f'],how='left')
T['s3']=3*(T.tpm-T.p3*T.tpa); T['s2']=2*(T.fgm-T.tpm-T.p2*(T.fga-T.tpa)); T['sL']=T.ftm-T.pl*T.fta
T['rit']=T.pos-T.m_posr*T.el*(T.to/T.m_to)**.6   # ritmo frente a lo que pide la línea previa
for c in ('tpa','fta','tov','ore','pf'): T['d_'+c]=T[c]-T['m_'+c+'r']*T.el
T['d_upos']=T.upos-T.m_uposr*360; T['d_q']=T.q-T.m_q; T['d_nst']=T.nst-T.m_nst; T['d_ast']=T.ast-T.m_ast
T['to_f']=T.to*(2880-T.el)/2880; T['dp']=T.pts-T.to*T.el/2880; T['trio']=T.r_fta_rec/2.6+T.r_fou_rec/1.9
T['ot']=(T.np>4).astype(int); T.to_parquet(D+'T.parquet')
print(len(T),T.groupby('m').size().to_dict()); print(T.groupby('ses')[['to','trio','rit','s3','dp','d_fta']].agg(lambda x:round(x.notna().mean(),3)).T); print(T[['rit','s3','s2','sL','d_fta','d_tpa','d_q','d_nst','d_ast','trio','dp']].describe().round(2).T); print('desv. trío',T.r_fta_rec.std(),T.r_fou_rec.std())
x=T[T.m=='M3']; print('puntos fin =base?', (x.fin==x.id.map(B.set_index('id').pts)).mean())
