"""Etapa 1. Uso: cajas.py m|w|wnba. Una fila por (partido, equipo, jugador de la plantilla) con lo que se sabía ANTES + si jugó. Cajas incompletas: no actualizan ni dan señal «de hoy»."""
import numpy as np,pandas as pd,numba as nb,glob,sys,time
t0=time.time(); L=sys.argv[1]; MP=200. if L!='wnba' else 200.
NB=['field_goals_made','field_goals_attempted','three_point_field_goals_made','three_point_field_goals_attempted','free_throws_made','free_throws_attempted','offensive_rebounds','defensive_rebounds','assists','steals','blocks','turnovers','fouls','points']
C=['game_id','season','season_type','game_date_time','athlete_id','athlete_display_name','athlete_position_abbreviation','team_id','opponent_team_id','minutes','starter','home_away','team_score','opponent_team_score']+NB
F=sorted(glob.glob(f'datos/{L}/*.parquet')) if L!='wnba' else sorted(glob.glob('/home/user/ag_datos/ola2_disciplina_basket/sdv/sportsdataverse/sportsdataverse-data/espn_wnba_player_boxscores/player_box_20[012]*.parquet'))
X=[]; PO=[]
for f in F:
    if L=='wnba' and int(f[-12:-8])<2012: continue
    a=pd.read_parquet(f,columns=C); a=a[a.athlete_id.notna()&a.team_id.notna()&a.opponent_team_id.notna()]
    PO.append(a[['athlete_id','athlete_position_abbreviation','athlete_display_name']].drop_duplicates('athlete_id',keep='last'))
    d=pd.DataFrame({'g':a.game_id.astype('int64'),'temp':a.season.astype('int16')-(L!='wnba'),'st':a.season_type.astype('int8'),'t':pd.to_datetime(a.game_date_time,utc=True),'j':a.athlete_id.astype('int64'),'e':a.team_id.astype('int32'),'r':a.opponent_team_id.astype('int32'),'mi':pd.to_numeric(a.minutes,errors='coerce').fillna(0).astype('float32'),'ti':a.starter.fillna(False).astype(bool),'casa':a.home_away.eq('home'),'pt':pd.to_numeric(a.team_score,errors='coerce').astype('float32'),'pr':pd.to_numeric(a.opponent_team_score,errors='coerce').astype('float32')})
    for c in NB: d[c]=pd.to_numeric(a[c],errors='coerce').fillna(0).astype('float32')
    X.append(d)
J=pd.concat(X,ignore_index=True); del X; J=J.drop_duplicates(['g','j']).sort_values(['t','g','casa'],kind='stable').reset_index(drop=True)
# partidos-equipo
k=(J.g.values[1:]!=J.g.values[:-1])|(J.e.values[1:]!=J.e.values[:-1]); ini=np.r_[0,np.flatnonzero(k)+1,len(J)]
G=J.iloc[ini[:-1]][['g','temp','st','t','e','r','casa','pt','pr']].reset_index(drop=True)
G['mt']=np.add.reduceat(J.mi.values,ini[:-1]); G['pj']=np.add.reduceat(J.points.values,ini[:-1]); G['ok']=(G.mt>=194)&(G.mt<=330)&((G.pj-G.pt).abs()<.5)
jc,ju=pd.factorize(J.j); G['te']=pd.factorize(G.temp.astype(int)*10**7+G.e)[0]
@nb.njit
def corre(ini,jc,mi,ti,V,pt,pr,mt,ok,temp,te,T,nj,nte,NS,nmax,DEC,DM):
    S=np.zeros((nj,NS)); M=np.zeros(nj); ag=np.zeros(nj); gt=np.zeros(nj,np.int32); ys=np.zeros(nj,np.int32); yl=np.full(nj,-1,np.int32); le=np.full(nj,-1,np.int64)
    MX=45; mem=np.full((nte,MX),-1,np.int64); nm=np.zeros(nte,np.int32); gp=np.zeros((nte,MX),np.int16); stt=np.zeros((nte,MX),np.int16); am=np.zeros((nte,MX)); ul=np.full((nte,MX),-1,np.int16); pr10=np.zeros((nte,MX)); ng=np.zeros(nte,np.int16); ra=np.full((nte,MX),0,np.int16)
    lg=np.zeros(NS); lgm=1e-9
    I=np.empty((nmax,8),np.int32); R=np.empty((nmax,4+NS),np.float32); n=0
    for g in range(len(ini)-1):
        a,z=ini[g],ini[g+1]; e=te[g]; y=temp[g]
        # alta de quien juega hoy y no era miembro (fila con gp=0)
        for q in range(a,z):
            if mi[q]<=0: continue
            p=jc[q]; f=False
            for k in range(nm[e]):
                if mem[e,k]==p: f=True; break
            if not f and nm[e]<MX: k=nm[e]; mem[e,k]=p; nm[e]+=1; gp[e,k]=0; ul[e,k]=ng[e]; am[e,k]=-1
        for k in range(nm[e]):
            p=mem[e,k]; fa=ng[e]-ul[e,k]
            if gp[e,k]>0 and le[p]!=e: continue   # ya está en otro equipo
            if fa>40: continue
            m=0.; t=0
            for q in range(a,z):
                if jc[q]==p: m=mi[q]; t=ti[q]; break
            I[n,0]=g; I[n,1]=p; I[n,2]=m>0; I[n,3]=t and m>0; I[n,4]=gp[e,k]; I[n,5]=fa if gp[e,k]>0 else 0; I[n,6]=ra[e,k]; I[n,7]=ys[p] if yl[p]==y else 0
            R[n,0]=am[e,k]; R[n,1]=stt[e,k]/max(gp[e,k],1); R[n,2]=M[p]; R[n,3]=ag[p] if gt[p]>0 else -1
            for s in range(NS): l=lg[s]/max(lgm,1); R[n,4+s]=((S[p,s]+300*l)/(M[p]+300)-l)*40
            n+=1
        if not ok[g]: 
            # caja mala: borra los altas de hoy sin partidos
            while nm[e]>0 and gp[e,nm[e]-1]==0: nm[e]-=1; mem[e,nm[e]]=-1
            continue
        for q in range(a,z):
            if mi[q]<=0: continue
            p=jc[q]; f=mi[q]/max(mt[g]/5,40.)
            S[p]*=DEC; M[p]=M[p]*DEC+mi[q]
            lg*=.99995; lgm=lgm*.99995+mi[q]
            for s in range(NS-2): S[p,s]+=V[q,s]; lg[s]+=V[q,s]
            S[p,NS-2]+=pt[g]*f; S[p,NS-1]+=pr[g]*f; lg[NS-2]+=pt[g]*f; lg[NS-1]+=pr[g]*f
            ag[p]=mi[q] if gt[p]==0 else ag[p]*DM+mi[q]*(1-DM); gt[p]+=1
            if yl[p]!=y: ys[p]=0; yl[p]=y
            ys[p]+=1; le[p]=e
            for k in range(nm[e]):
                if mem[e,k]==p:
                    am[e,k]=mi[q] if gp[e,k]==0 else am[e,k]*DM+mi[q]*(1-DM); 
                    ra[e,k]=ra[e,k]+1 if ul[e,k]==ng[e] else 1
                    gp[e,k]+=1; stt[e,k]+=ti[q]; ul[e,k]=ng[e]+1; break
        ng[e]+=1
    return I[:n],R[:n],ng
V=J[NB].values.astype('float32'); NS=len(NB)+2
I,R,ng=corre(ini,jc,J.mi.values,J.ti.values,V,G.pt.values,G.pr.values,G.mt.values,G.ok.values,G.temp.values.astype(np.int64),G.te.values,0,len(ju),G.te.max()+1,NS,len(G)*24,.98,.85)
# ra: partidos seguidos jugados hasta su último partido; falt: partidos seguidos ya perdidos antes de hoy
G['ng']=G.groupby('te').cumcount()
P=pd.DataFrame(I,columns=['gi','p','ju','ti','gp','falt','ra','ys']); 
for q,c in enumerate(['am','stt','M','ag']): P[c]=R[:,q]
Z=R[:,4:]; P['j']=ju[P.p.values]; P['ju']=P.ju.astype(bool); P['ti']=P.ti.astype(bool)
mm=J[['g','e','j','mi']]; P['g']=G.g.values[P.gi]; P=P.merge(mm[['g','j','mi']],on=['g','j'],how='left'); P['mi']=P.mi.fillna(0)
P.to_pickle(f'datos/P_{L}.pkl'); np.save(f'datos/Z_{L}.npy',Z); G.to_pickle(f'datos/G0_{L}.pkl'); pd.concat(PO).drop_duplicates('athlete_id',keep='last').to_pickle(f'datos/pos_{L}.pkl')
print(L,len(G),P.shape,'caja ok %.3f'%G.ok.mean(),time.time()-t0); print(P[P.gp>5].describe().T.to_string())
