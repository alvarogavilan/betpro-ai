# Cruce titulares × apercibidos según PROTOCOLO.md. Uso: python3 cruce.py <dir tm> <dir json> [muestra]
import sys,re,json,glob,unicodedata,numpy as np,pandas as pd
from urllib.parse import unquote
TM,D=sys.argv[1:3]
def lim(s): s=unicodedata.normalize('NFD',unquote(str(s))).encode('ascii','ignore').decode().lower(); return ' '+re.sub(r'[^a-z0-9]+',' ',s).strip()+' '
LIGA={**{k:'ES1' for k in('estadiodeportivo','futbolfantasy','jornadaperfecta','comuniate','okdiario')},'fantacalcio':'IT1','sosfanta':'IT1','abola':'PO1','record':'PO1','sportsmole':'GB1','standard':'GB1'}
F=pd.DataFrame([r for f in glob.glob(D+'/noticiastarj__historico_*.json') for r in json.load(open(f))['filas']],columns=['fuente','url','mod','mapa']).drop_duplicates('url')
def fecha(r):
    u=r.url
    for p,o in((r'-(20\d\d)(\d\d)(\d\d)-\d+',(1,2,3)),(r'/(20\d\d)/(\d\d)/(\d\d)/',(1,2,3)),(r'(20\d\d)(\d\d)(\d\d)\d{6,}',(1,2,3)),(r'/(\d\d)_(\d\d)_(20\d\d)/',(3,2,1))):
        m=re.search(p,u)
        if m: return '-'.join(m.group(k) for k in o),1
    return (r.mapa,1) if r.mapa else (str(r['mod'])[:10],0)
F[['f','propia']]=F.apply(lambda r:pd.Series(fecha(r)),axis=1); F['f']=pd.to_datetime(F.f,errors='coerce'); F=F[F.f.notna()]
e=F[F.propia==0].copy(); 
z=F[(F.propia==1)&(F.fuente=='estadiodeportivo')]; ret=(pd.to_datetime(z['mod'].str[:10],errors='coerce')-z.f).dt.days; print('Estadio Deportivo, retraso de la modificación en días (mediana, p90, >3 días):',ret.median(),ret.quantile(.9),round((ret>3).mean(),3))
for q in('futbolfantasy','comuniate'):
    k=F.fuente==q; x=F[k].assign(id=F[k].url.str.extract(r'noticias/(\d+)')[0].astype(float)).sort_values('id'); mm=x.f[::-1].cummin()[::-1]; print(q,'corregidas',round((mm!=x.f).mean(),3),'| de más de 3 días',round(((x.f-mm).dt.days>3).mean(),3)); F.loc[mm.index,'f']=mm
F=F[F.fuente!='sportsmole']; F['liga']=F.fuente.map(LIGA)
F['t']=[lim(re.sub(r'^https?://[^/]+','',u)) for u in F.url]
TAR=r' apercib|amarill|tarjeta|sancion|ciclo |diffid|giall|ammoni|squalific|cartellin|amarel|cartao|cartoes|castig|pendurad|suspens|suspended|suspension|yellow|booking|booked'
RIES=r' apercib| alerta amarel| aviso amarel| no limite| alerta amarill|al borde|suspension risk|risk suspension|diffidat|pendurad| em risco|one booking|suspension risk|risk of suspension|limpi|forz[ao]|forca|cumplir ciclo|provoc|una amarilla|un giallo| um amarelo|a um cartao'
INT=r'forzar|forzo |forzad|limpiar|limpio de|cumplir ciclo|provoc|buscar? (la )?amarilla|forcar|forcou|forcad|limpar'
F=F[F.t.str.contains(TAR+'|limpi|limpar')&F.liga.notna()]
# baloncesto, motor, tenis fuera
F=F[~F.url.str.contains('/motor/|/polideportivo/|/baloncesto/|/tenis/|/modalidades/|/famosos/|/boxeo/|/rugby/')]
print(F.groupby(['fuente',F.f.dt.year]).size().unstack(0).fillna(0).astype(int).to_string())
A=pd.read_pickle('/home/user/ag_datos/ideas/tm/A.pkl'); A['date']=pd.to_datetime(A.date); A=A[A.competition_id.isin(['ES1','IT1','PO1','GB1'])&(A.season>=2017)]
P=pd.read_csv(TM+'/players.csv.gz',usecols=['player_id','name','last_name']).set_index('player_id'); C=pd.read_csv(TM+'/clubs.csv.gz',usecols=['club_id','name']).set_index('club_id').name
CL='player_club_id'
def nombre(i):
    n=P.name.get(i); 
    return lim(n).split() if isinstance(n,str) else []
STOP={'real','club','futbol','calcio','football','sporting','united','city','deportivo','atletico','athletic','associazione','sportiva','unione','societa','clube','desportivo','fc','cf','ud','sd','cd','rcd','ac','as','ss','us','ssc','sc','cp','sl','sociedad','balompie','barcelona','spal','1909','1913','verona','associacao','academica','futebol','internazionale','sport','town','hotspur','albion','wanderers','de','la','and','hove','vigo','foot'}
ALI={'FC Barcelona':['barcelona','barca'],'Real Madrid':['real madrid'],'Atletico de Madrid':['atletico'],'Athletic Bilbao':['athletic'],'Real Sociedad':['real sociedad'],'Inter Milan':['inter'],'Football Club Internazionale Milano S.p.A.':['inter'],'Associazione Calcio Milan':['milan'],'Associazione Sportiva Roma':['roma'],'Juventus Football Club':['juventus','juve'],'Sporting CP':['sporting'],'Sport Lisboa e Benfica':['benfica'],'Futebol Clube do Porto':['porto'],'FC Porto':['porto'],'Celta de Vigo':['celta'],'Manchester City':['manchester city','man city'],'Manchester United':['manchester united','man utd'],'Verona Hellas Football Club':['verona'],'Hellas Verona':['verona']}
def club(i):
    n=str(C.get(i,'')); b=unicodedata.normalize('NFD',n).encode('ascii','ignore').decode()
    return ALI.get(b) or ALI.get(n) or [w for w in lim(n).split() if len(w)>=4 and w not in STOP][:1]
A['prev']=A.date
J=A[['competition_id','season',CL,'date']].drop_duplicates().sort_values('date'); J['prev']=J.groupby(['competition_id','season',CL]).date.shift(1); J['prev']=J.prev.fillna(J.date-pd.Timedelta(days=14)); A=A.drop(columns='prev').merge(J,on=['competition_id','season',CL,'date'])
A['prev']=A[['prev']].join(A.date-pd.Timedelta(days=30),rsuffix='x').max(axis=1)
# clave de nombre: mononimo o último apellido; únicos por liga-temporada
A['tok']=A.player_id.map({i:tuple(nombre(i)) for i in A.player_id.unique()}); A['ape']=[t[-1] if t else '' for t in A.tok]
u=A.drop_duplicates(['competition_id','season','player_id']); rep=u.groupby(['competition_id','season','ape']).player_id.nunique(); A['rep']=[rep[(a,b,c)] for a,b,c in zip(A.competition_id,A.season,A.ape)]
COM={'jose','juan','luis','pedro','carlos','david','diego','silva','santos','mario','victor','angel','marco','paulo','bruno','lucas','castro','cruz','costa','rocha','reis','young','white','rice','ward','king','wood','bueno','moreno','torres','puerto','campos','blanco','rojo','roja','tarjeta','amarillo','partido','castigo','torre','baja','marin','leon','gallo','bravo','grande','long','mina','plata','pepe','vela'}
B=A[(((A.competition_id!='GB1')&(A.lleva==4))|((A.competition_id=='GB1')&(A.lleva==4)&(A.jor<=19))|(A.competition_id.isin(['ES1','IT1'])&(A.lleva==9))|((A.competition_id=='PO1')&(A.lleva==8)))].copy()
B['prin']=B.lleva==4
hay=F.groupby('liga').apply(lambda x:x.groupby(np.where(x.f.dt.month>=7,x.f.dt.year,x.f.dt.year-1)).size()); print(hay)
if isinstance(hay,pd.DataFrame): hay=hay.stack()
B=B[[hay.get((l,s),0)>=(250 if l=='IT1' else 300) for l,s in zip(B.competition_id,B.season)]]
G={l:x.sort_values('f').reset_index(drop=True) for l,x in F.groupby('liga')}
o=[]
for r in B.itertuples():
    X=G[r.competition_id]; a,b=X.f.searchsorted(r.prev),X.f.searchsorted(r.date); V=X.iloc[a:b]; n1=n2=n3=n4=False; tit=''
    if len(V) and r.ape:
        cs=club(getattr(r,CL)); ncl=V.t.apply(lambda t:any(' '+c+' ' in t for c in cs)) if cs else pd.Series(False,index=V.index)
        full=' '+' '.join(r.tok)+' '; k=' '+r.ape+' '; m=V.t.str.contains(full,regex=False)
        if len(r.ape)>=4:
            s=V.t.str.contains(k,regex=False); m|= s if (r.rep==1 and r.ape not in COM) else s&(ncl|V.t.str.contains(' '+r.tok[0]+' ',regex=False))
        n1=bool(m.any()); n4=bool((m&V.t.str.contains(RIES)).any()); m2=ncl&V.t.str.contains(RIES); n2=bool(m2.any()); n3=bool(((m|m2)&V.t.str.contains(INT)).any()); tit=' || '.join(V.url[m|(m2)].head(3))
    o.append((n1,n2,n3,n4,tit))
B[['n1','n2','n3','n4','tit']]=pd.DataFrame(o,index=B.index)
B.to_pickle(D+'/cruce.pkl'); print('apercibidos',len(B),B.groupby(['competition_id','season']).size().unstack(0).to_string()); print(B.groupby('competition_id')[['n1','n2','n3','n4']].sum())
rng=B[B.n1].sample(min(60,int(B.n1.sum())),random_state=7)
for r in rng.itertuples(): print(str(r.date)[:10],P.name[r.player_id],'|',re.sub(r'https?://(www\.)?','',r.tit)[:230])
