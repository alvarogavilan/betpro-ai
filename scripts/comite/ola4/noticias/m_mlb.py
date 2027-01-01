import sys,csv,glob; sys.path.insert(0,'/home/user/ag_datos/ola4/noticias'); from com import *
from collections import Counter,defaultdict
R='/home/user/ag_datos/'; W=R+'ola4/noticias/dat/'
T={'ANA':'LAA','CHA':'CWS','CHN':'CUB','KCA':'KAN','LAN':'LAD','NYA':'NYY','NYN':'NYM','SDN':'SDG','SFN':'SFO','SLN':'STL','TBA':'TAM','FLO':'MIA'}
G=[]
for f in sorted(glob.glob(W+'GL*.TXT')):
    for r in csv.reader(open(f)):
        al=lambda o:[r[o+3*k] for k in range(9)]
        G.append((int(r[0]),int(r[1]),T.get(r[3],r[3]),T.get(r[6],r[6]),int(r[9]),int(r[10]),r[12],al(105),al(132)))
G=pd.DataFrame(G,columns=['d','dh','a','h','pa','ph','dn','la','lh']).sort_values(['d','dh']).reset_index(drop=True)
H=defaultdict(list); X={k+l:np.zeros(len(G),int) for k in('hab','top') for l in'ha'}; X['dtn_h']=np.zeros(len(G),bool); X['dtn_a']=X['dtn_h'].copy()
for i,(d,dh,a,h,pa,ph,dn,la,lh) in enumerate(G.itertuples(index=False)):
    for l,e,al in(('h',h,lh),('a',a,la)):
        v=H[d//10000,e]
        if len(v)>=20:
            c=Counter();t=Counter()
            for _,_,z in v[-20:]:
                for k,p in enumerate(z): c[p]+=1; t[p]+=k<5
            fal=[p for p in c if c[p]>=14 and p not in al]; X['hab'+l][i]=len(fal); X['top'+l][i]=sum(t[p]>=.6*c[p] for p in fal)
            X['dtn_'+l][i]=dn=='D' and v[-1][1]=='N' and (pd.Timestamp(str(d))-pd.Timestamp(str(v[-1][0]))).days==1
        v.append((d,dn,al))
G=pd.concat([G,pd.DataFrame(X)],axis=1)
# cuotas de SBR
A=[]
ren={'CUB':'CUB','CHC':'CUB','LOS':'LAD','WSH':'WAS','SFG':'SFO','SDP':'SDG','TBR':'TAM','TB':'TAM','KC':'KAN','KCR':'KAN','SF':'SFO','SD':'SDG','BRS':'BOS','ATH':'OAK'}
for y in range(2010,2022):
    x=pd.read_excel(glob.glob(R+f'sbr/xlsx/**/mlb-odds-{y}.xlsx',recursive=True)[0]); x.columns=[str(c).strip() for c in x.columns]; c=list(x.columns); io=next(k for k,z in enumerate(c) if z.replace(' ','').lower()=='closeou')
    v=x.iloc[0::2].reset_index(drop=True); h=x.iloc[1::2].reset_index(drop=True)
    A.append(pd.DataFrame(dict(d=y*10000+pd.to_numeric(v['Date']),a=v['Team'].str.upper().replace(ren),h=h['Team'].str.upper().replace(ren),pa=pd.to_numeric(v['Final'],errors='coerce'),ph=pd.to_numeric(h['Final'],errors='coerce'),ca=pd.to_numeric(v['Close'],errors='coerce'),ch=pd.to_numeric(h['Close'],errors='coerce'),to=pd.to_numeric(h.iloc[:,io],errors='coerce'),qu=pd.to_numeric(h.iloc[:,io+1],errors='coerce'))))
A=pd.concat(A); dec=lambda a:np.where(a.abs()>=100,np.where(a>0,1+a/100,1+100/a.abs()),np.nan); A['qa'],A['qh'],A['qu']=dec(A.ca),dec(A.ch),dec(A.qu)
# el marcador solo desempata dobles jornadas; se descarta si no es único
A=A.drop_duplicates(['d','a','h','pa','ph'],keep=False); D=G.merge(A,on=['d','a','h','pa','ph'],how='left')
print('sin equipo cruzado',set(G.h)-set(A.h),set(A.h)-set(G.h)); m=1/D.qa+1/D.qh; D.loc[~m.between(1.0,1.10),['qa','qh']]=np.nan; D.loc[~D.to.between(5,16),'to']=np.nan
print('partidos',len(D),'con ganador',D.qa.notna().sum(),'con total',D.to.notna().sum(),'margen',(m[m.between(1,1.1)].mean()-1).round(3),'Brier',((1/D.qh/m-(D.ph>D.pa))**2)[D.qh.notna()].mean().round(4))
y=D.d//10000; D['fase']=np.where(y<=2014,1,np.where(y<=2017,2,3)); D['faseT']=D.fase; D['dia']=D.d
g=(D.ph>D.pa); D['uH']=np.where(D.qh.isna(),np.nan,np.where(g,D.qh-1,-1)); D['uA']=np.where(D.qa.isna(),np.nan,np.where(~g,D.qa-1,-1)); D['uU']=liq((D.to-D.ph-D.pa).values,q(D.qu).values)
S=[junta(D,D.habh>=4,D.haba>=4,'M1 faltan ≥4 habituales'),junta(D,D.toph>=2,D.topa>=2,'M2 faltan ≥2 buenos'),junta(D,(D.toph>=2)&D.dtn_h,(D.topa>=2)&D.dtn_a,'M3 día tras noche')]
S=pd.concat(S); S.to_pickle(W+'A_mlb.pkl'); D.to_pickle(W+'D_mlb.pkl'); tabla(S,sys.argv[1:])
