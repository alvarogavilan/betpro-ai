import pandas as pd,numpy as np
S=pd.read_pickle('S.pkl');D=pd.read_pickle('C.pkl')
def est(x):
    n=len(x)
    if n<2: return f'n {n}'
    m=x.u.mean(); s=(x.u-m).groupby(x.dia).sum(); return f'n {n} {100*m:+.1f}% z {m*n/np.sqrt((s**2).sum()+1e-9):.2f}'
K=D.drop_duplicates(['dep','id','casa']).set_index(['dep','id','casa'])
S=S.join(K[['to','qo','qu','sp','sh','sa','mh','ma','Cto','Csp','Cph']],on=['dep','id','casa'])
# 1) ¿cuántas otras casas (grupos) tienen su misma línea o mejor?
n=D[D.to.notna()].drop_duplicates(['dep','id','g','to'])
for (d,mk,X,c) in [('ncaaf','total',1,'MATCHBOOK'),('ncaaf','total',1,'Sports Interaction'),('ncaaf','total',1,'5Dimes & sportbet'),('ncaaf','total',1,'bet365'),('ncaaf','total',1,'PINNACLE'),('ncaaf','total',1,'*'),('nfl','handicap',1,'Bet365 (otra hora)'),('nfl','handicap',1,'Caesars Sportsbook'),('nfl','handicap',1,'*')]:
    x=S[(S.dep==d)&(S.mk==mk)&(S.X==X)]; x=x if c=='*' else x[x.casa==c]; col='to' if mk=='total' else 'sp'
    A=D[(D.dep==d)&D[col].notna()].groupby(['id','g'])[col].median().reset_index(); z=x[['id','g','lado',col,'u','dia','y','casa']].merge(A,on='id',suffixes=('','_2')); z=z[z.g!=z.g_2]
    bien=np.where(z.lado.isin(['Mas','visita']),z[col+'_2']<=z[col],z[col+'_2']>=z[col]); z['b']=bien; q=z.groupby(['id','lado','casa']).b.sum(); x=x.join(q.rename('ap'),on=['id','lado','casa'])
    print(d,mk,c,'| todo',est(x),'| sola',est(x[x.ap==0]),'| acompañada ≥1',est(x[x.ap>=1]),'| lados',{l:est(v) for l,v in x.groupby('lado')}); 
    print('    años',{int(y):f'{len(v)}:{100*v.u.mean():+.0f}' for y,v in x.groupby('y')}, 'cuota media',round((x.qo.where(x.lado=='Mas',x.qu) if mk=='total' else x.sh.where(x.lado=='local',x.sa)).mean(),3))
# 2) NFL: ¿la casa apartada está en la línea VIEJA? cierre nflverse y apertura SBR
g=pd.read_csv('/home/user/datos/nvp/games.csv',low_memory=False).drop_duplicates('game_id').set_index('game_id'); o=pd.read_csv('/home/user/datos/nvp/sbr_nfl.csv').drop_duplicates('game_id').set_index('game_id')
x=S[(S.dep=='nfl')&(S.mk=='handicap')&(S.X==1)].copy(); x['cier']=-x.id.map(g.spread_line); print('NFL hándicap: |mediana−cierre|',(x.Csp-x.cier).abs().mean().round(2),' |casa−cierre|',(x.sp-x.cier).abs().mean().round(2))
x=S[(S.dep=='nfl')&(S.mk=='total')&(S.X==1)].copy(); x['c']=x.id.map(g.total_line); x['o']=x.id.map(o.to_o); x=x[x.o.notna()]; m=x.c-x.o; print('NFL total: n',len(x),'|mediana−cierre|',(x.Cto-x.c).abs().mean().round(2),'|casa−cierre|',(x.to-x.c).abs().mean().round(2),'|casa−apertura|',(x.to-x.o).abs().mean().round(2),'|mediana−apertura|',(x.Cto-x.o).abs().mean().round(2))
# 3) NCAAF: apertura guardada
c=pd.read_csv('/home/user/ag_datos/cfb/lin.csv.gz',usecols=['game_id','market_type','opening_lines'],low_memory=False); c=c[(c.market_type=='total')&c.opening_lines.notna()]; c['id']=c.game_id.astype(str).str.split('.').str[0]; op=c.groupby('id').opening_lines.median()
B=pd.read_pickle('/home/user/ag_datos/cfb/base.pkl'); print('otot',B.otot.notna().sum(), 'op',len(op))
for c in('MATCHBOOK','Sports Interaction','5Dimes & sportbet','bet365','PINNACLE','BOVADA & bodog'):
    x=S[(S.dep=='ncaaf')&(S.mk=='total')&(S.X==1)&(S.casa==c)]; q=x[x.casa==c]; sb=D[(D.dep=='ncaaf')&(D.casa==c)&D.to.notna()&D.Cto.notna()]; r=sb.h+sb.a
    e=sb.to-sb.Cto; b=np.polyfit(e,r-sb.Cto,1)[0]; print(c,'se aparta ≥1 en',f'{100*(e.abs()>=1).mean():.1f}%','| cuánto acierta su desvío (1=ella tiene razón, 0=los demás)',round(b,2))
