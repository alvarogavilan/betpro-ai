"""Etapa 1: una fila por (partido, equipo, jugador de la plantilla activa) con lo que se sabía ANTES del partido + si jugó y si fue titular ese día."""
import numpy as np,pandas as pd,glob,sys,time
D0='/home/user/ag_datos/ola2_disciplina_basket/sdv/sportsdataverse/sportsdataverse-data/espn_nba_player_boxscores/'
t0=time.time()
NB=['field_goals_made','field_goals_attempted','three_point_field_goals_made','three_point_field_goals_attempted','free_throws_made','free_throws_attempted','offensive_rebounds','defensive_rebounds','assists','steals','blocks','turnovers','fouls','points']
C=['game_id','season','season_type','game_date_time','athlete_id','athlete_display_name','team_id','opponent_team_id','minutes','starter','did_not_play','plus_minus','home_away','team_score','opponent_team_score','athlete_position_abbreviation']+NB
L=[]
for y in range(2004,2028):
    a=pd.read_parquet(D0+f'player_box_{y}.parquet'); a['reason']=a['reason'] if 'reason' in a else None; L.append(a[C+['reason']])
J=pd.concat(L,ignore_index=True); J=J[J.athlete_id.notna()]
J['game_id']=J.game_id.astype('int64').astype(str); J['j']=J.athlete_id.astype('int64'); J['e']=J.team_id.astype(int); J['r']=J.opponent_team_id.astype(int)
J=J[J.e.between(1,30)&J.r.between(1,30)]                                   # fuera selecciones del All-Star
J['pm']=pd.to_numeric(J.plus_minus.astype(str).str.replace('+',''),errors='coerce'); J['mi']=J.minutes.fillna(0).astype(float)
J['t']=pd.to_datetime(J.game_date_time,utc=True); J=J.drop_duplicates(['game_id','j']).sort_values(['t','game_id','e']).reset_index(drop=True)
J['temp']=J.season-1; 
for c in NB: J[c]=pd.to_numeric(J[c],errors='coerce').fillna(0.)
pd.to_pickle(J[['game_id','temp','season_type','t','j','athlete_display_name','e','r','mi','starter','reason','pm','home_away','team_score','opponent_team_score','athlete_position_abbreviation']+NB],'datos/J.pkl')
NS=len(NB)+5 # + tmo, tmd (puntos del equipo y del rival por 48 cuando juega), pm/48, minutos con pm, usos libres
st={}; eq={}; R=[]; RT=[]
lg=np.zeros(NS); lgm=0.
ids=J.game_id.values; e_=J.e.values; cort=np.flatnonzero(np.r_[True,(ids[1:]!=ids[:-1])|(e_[1:]!=e_[:-1])]); cort=np.r_[cort,len(J)]
V=J[NB].values; mi=J.mi.values; jj=J.j.values; ti=J.starter.fillna(False).values.astype(bool); pm=J.pm.values; tp=J.team_score.astype(float).values; op=J.opponent_team_score.astype(float).values; tem=J.temp.values; T=J.t.values.astype('datetime64[s]').astype('int64')/86400.; rs=J.reason.fillna('').astype(str).str.upper().str.contains('COACH').values
DEC=.985; DM=.85; KM=350.
pend=[]
def aplica(pend):
    """actualiza estados con los partidos del bloque (misma hora de inicio no se cruzan: se aplica al cambiar de partido del mismo equipo)"""
n=len(cort)-1; i=0
while i<n:
    # los dos equipos del partido van seguidos
    k=i+1 if i+1<n and ids[cort[i+1]]==ids[cort[i]] else i
    bl=range(i,k+1); upd=[]
    for b in bl:
        a,z=cort[b],cort[b+1]; E=e_[a]; y=tem[a]; t=T[a]
        s=eq.get(E)
        if s is None or s['y']!=y: s=eq[E]={'y':y,'n':0,'m':{},'ult':None}
        hoy={jj[q]:q for q in range(a,z)}
        mem=s['m']
        # miembros: quien ya jugó con este equipo esta temporada (y no ha jugado después con otro) o jugó/figura hoy
        ks=[p for p in mem if st[p]['e']==E]+[p for p in hoy if (p not in mem) or st[p]['e']!=E]
        for p in ks:
            q=hoy.get(p); m=mem.get(p); x=st.get(p)
            if q is None and (m is None or s['n']-m['u']>30): continue
            ju=q is not None and mi[q]>0
            if x is None and not ju: continue
            if m is not None and st[p]['e']==E: gp,u,am,stt,pt=m['gp'],s['n']-m['u']-0,m['am'],m['st']/max(m['gp'],1),np.mean([g in m['ult'] for g in range(max(0,s['n']-10),s['n'])]) if s['n'] else 0.
            else: gp,u,am,stt,pt=0,-1,np.nan,np.nan,0.
            if x is None: M=0.; S=np.zeros(NS); ag=0.; gt=0; lt=np.nan; le=0; ys=0
            else: M=x['M'];S=x['S'];ag=x['am'];gt=x['gt'];lt=x['t'];le=x['e'];ys=x['gy'] if x['y']==y else 0
            lr=lg/max(lgm,1)*1.
            rate=((S+KM*lr)/(M+KM)-lr)*48
            R.append((ids[a],E,p,ju,bool(ju and ti[q]),bool(q is not None and rs[q]),gp,u,am,stt,pt,M,ag,gt,ys,(t-lt) if lt==lt else np.nan,le)); RT.append(rate)
        R_ot=mi[a:z].sum()/5; upd.append((a,z,E,s,y,t,max(R_ot,48.)))
    for a,z,E,s,y,t,mt in upd:
        for q in range(a,z):
            if mi[q]<=0: continue
            p=jj[q]; x=st.get(p)
            if x is None: x=st[p]={'M':0.,'S':np.zeros(NS),'am':mi[q],'gt':0,'e':E,'t':t,'y':y,'gy':0}
            if x['y']!=y: x['gy']=0; x['y']=y
            vec=np.empty(NS); vec[:NS-5]=V[q]; f=mi[q]/mt; vec[NS-5]=tp[q]*f; vec[NS-4]=op[q]*f; hp=pm[q]==pm[q]; vec[NS-3]=pm[q]-(tp[q]-op[q])*f if hp else 0.; vec[NS-2]=mi[q] if hp else 0.; vec[NS-1]=0
            x['S']=x['S']*DEC+vec; x['M']=x['M']*DEC+mi[q]; x['am']=x['am']*DM+mi[q]*(1-DM); x['gt']+=1; x['gy']+=1; x['e']=E; x['t']=t
            lg=lg*.9999+vec; lgm=lgm*.9999+mi[q]
            m=s['m'].get(p)
            if m is None or m['y']!=y: m=s['m'][p]={'y':y,'gp':0,'st':0,'am':mi[q],'u':0,'ult':set()}
            m['gp']+=1; m['st']+=ti[q]; m['am']=m['am']*DM+mi[q]*(1-DM); m['u']=s['n']+1; m['ult'].add(s['n'])
            if len(m['ult'])>12: m['ult']={g for g in m['ult'] if g>=s['n']-12}
        s['n']+=1
    i=k+1
P=pd.DataFrame(R,columns=['id','e','j','ju','ti','co','gp','falt','am','stt','pt','M','ag','gt','ys','dias','le'])
RT=np.array(RT,dtype='float32')
for q,c in enumerate(NB+['tmo','tmd','onoff','mpm']): P['r_'+c]=RT[:,q]
P['e']=P.e.astype('int16'); P.to_pickle('datos/P.pkl'); print(P.shape,time.time()-t0); print(P[P.gp>20].describe().T.to_string())
