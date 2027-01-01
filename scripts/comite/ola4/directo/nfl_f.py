import sys,re; from base import *
AB='abrir' in sys.argv
import glob
H=[g for g in glob.glob('/home/user/ag_datos/sbr/html/**/nfl-odds-*',recursive=True)]; print(len(H),H[:2])
def n(x):
    s=str(x).strip().lower()
    if s in('pk','p',"pk'",'-pk'): return 0.
    try: return float(s)
    except: return np.nan
def filas(f):
    return [[re.sub('<[^>]+>','',x).strip() for x in re.findall(r'<td.*?</td>',r,re.S)] for r in re.findall(r'<tr.*?</tr>',open(f,errors='ignore').read(),re.S)]
R=[]
for f in sorted(H):
    y0=int(re.search(r'(\d{4})-\d\d',f)[1]); q=filas(f)
    if not q: continue
    c={k:i for i,k in enumerate(q[0])}; q=[x for x in q[1:] if len(x)==len(c) and x[c['VH']] in 'VHN']; i=0
    while i<len(q)-1:
        a,b=q[i],q[i+1]
        if (a[c['VH']],b[c['VH']]) not in(('V','H'),('N','N')): i+=1; continue
        i+=2; md=int(a[c['Date']]); g=lambda x,k:n(x[c[k]]); l,s=g(b,'2H'),g(a,'2H')
        R.append(dict(gd='%d-%02d-%02d'%(y0+(md<800),md//100,md%100),temp=y0,fh=g(b,'Final'),fa=g(a,'Final'),h1=g(b,'1st')+g(b,'2nd'),v1=g(a,'1st')+g(a,'2nd'),l2=max(l,s),s2=(-min(l,s) if l<s else min(l,s))))
S=pd.DataFrame(R); k=['gd','fh','fa']; S=S[~S.duplicated(k,keep=False)]; L=[]
for y in range(2007,2022):
    d=pd.read_parquet(f'/home/user/ag_datos/cruces/nfl/{y}.parquet',columns=['game_id','play_id','game_date','qtr','home_team','away_team','posteam','defteam','desc','total_home_score','total_away_score'])
    e=d.groupby('game_id').agg(gd=('game_date','first'),fh=('total_home_score','max'),fa=('total_away_score','max'),h=('home_team','first'),a=('away_team','first')); x=d[(d.qtr<=2)&d.desc.fillna('').str.contains('injured during|returned to the game')]
    I={}
    for r in x.itertuples():
        for m in re.finditer(r"([A-Z]{2,3})-(\d+)-([^*]{2,40}?) was injured during",r.desc): I.setdefault(r.game_id,{})[(m[1],m[2])]='D' if r.defteam==m[1] or (r.defteam in('LA','LAC','LV') and m[1] in('STL','SD','OAK','LAR','LA','LAC','LV') ) else 'O'
        for m in re.finditer(r"([A-Z]{2,3})-(\d+)-[^*]{2,40}? has returned",r.desc): I.get(r.game_id,{}).pop((m[1],m[2]),None)
    al=lambda t:{'LA':('LA','LAR','STL'),'LAC':('LAC','SD'),'LV':('LV','OAK'),'ARI':('ARI','ARZ'),'BAL':('BAL','BLT'),'CLE':('CLE','CLV'),'HOU':('HOU','HST'),'JAX':('JAX','JAC')}.get(t,(t,))
    for g,r in e.iterrows():
        o=I.get(g,{}); c=lambda t,p:sum(1 for (tt,_),v in o.items() if tt in al(t) and (p is None or v==p)); L.append(dict(game_id=g,gd=r.gd,fh=r.fh,fa=r.fa,tot=len(o),ih=c(r.h,None),ia=c(r.a,None),dh=c(r.h,'D'),da=c(r.a,'D'),oh=c(r.h,'O'),oa=c(r.a,'O')))
E=pd.DataFrame(L); E=E[~E.duplicated(k,keep=False)]; d=S.merge(E,on=k); d=d[d.l2.between(10,38)&(d.s2.abs()<15)]
print('partidos',len(d),'lesiones por partido',d.tot.mean().round(2),'asignadas',((d.ih+d.ia).sum()/d.tot.sum()).round(3)); print(d.groupby('temp')[['tot']].mean().round(2).T.to_string())
zs=(d.fh-d.h1)-(d.fa-d.v1)+d.s2; zt=d.fh+d.fa-d.h1-d.v1-d.l2; f=np.where(d.temp<=2013,1,np.where(d.temp<=2017,2,3)); dia=d.gd; yr=d.temp.values; T=lambda m,z:np.where(m,paga(z),np.nan); print('control',zs.mean().round(2),zt.mean().round(2))
x=d.ih-d.ia
for n_,nom in((2,'F1'),(3,'F2')): s=np.where(x>=n_,-1,np.where(x<=-n_,1,0)); reg(f'{nom} diferencia de lesionados ≥{n_} → contra',T(s!=0,zs*s),f,dia,abrir=AB,anyo=yr)
h,a=(d.dh>=2)&(d.da<=1),(d.da>=2)&(d.dh<=1); s=np.where(h,-1,1); reg('F3 ≥2 defensores lesionados → Más',T(h|a,zt),f,dia,abrir=AB,anyo=yr); reg('F4 ≥2 defensores → contra',T(h|a,zs*s),f,dia,abrir=AB,anyo=yr)
h,a=(d.oh>=2)&(d.oa<=1),(d.oa>=2)&(d.oh<=1); s=np.where(h,-1,1); reg('F5 ≥2 atacantes lesionados → Menos',T(h|a,-zt),f,dia,abrir=AB,anyo=yr); reg('F6 ≥2 atacantes → contra',T(h|a,zs*s),f,dia,abrir=AB,anyo=yr); fin()
