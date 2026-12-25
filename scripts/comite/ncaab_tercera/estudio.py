# Uso: estudio.py <ncaab.pkl> <caja.pkl> <dir xlsx sbr> [ciego]
import sys,os; exec(compile(open(os.path.dirname(os.path.abspath(__file__))+'/base.py').read(),'base','exec'))
CIEGO=len(sys.argv)>4 and sys.argv[4]=='ciego'; V=[]; G_={}; f=D.f.values; ok=val.values
def pr(fam,nom,sel,u,fases=None):
    """sel(fase)-> máscara; con percentiles el umbral se fija en la fase anterior"""
    ff=f if fases is None else fases; U=D[u].values if isinstance(u,str) else u
    s1,s2=[(np.asarray(sel(x) if callable(sel) else sel,bool)&(ff==y)) for x,y in ((1,1),(1,2))]; a,b=inf(U[s1]),inf(U[s2]); pasa=a[3]>1 and b[3]>1; l=f'{fam:>2} {nom:58s}| {tx(a)} | {tx(b)}'
    if pasa:
        l+=' *PASA*'
        if CIEGO: s3=np.asarray(sel(2) if callable(sel) else sel,bool)&(ff==3); l+=f' | CIEGO {tx(inf(U[s3]))} '+' '.join(f'{y}:{100*np.nanmean(U[s3&(D.temp.values==y)]):+.0f}' for y in sorted(set(D.temp.values[s3])))
    V.append(pasa); print(l,flush=True)
    if pasa and CIEGO: G_[nom]=(np.asarray(sel(2) if callable(sel) else sel,bool),U)
def cola(x,p,alto,base=True):
    x=np.asarray(x,float); b=np.asarray(base)&ok if base is not True else ok
    def s(fase):
        r=x[b&(f<=fase)&~np.isnan(x)]; u=np.quantile(r,1-p if alto else p); return b&((x>=u) if alto else (x<=u))
    return s
def lado(m,a,b): return np.where(m,D[a],D[b])
N=D.neu.values
print('partidos con línea',int(ok.sum()),'a ciegas, 2 primeras fases: Menos',tx(inf(D.uM[f<3].values)),'Más',tx(inf(D.uO[f<3].values)),'local',tx(inf(D.uH[f<3].values)))
# 1 balón
mh=[marca(a,b) for a,b in zip(D.h,D.temp)]; ma=[marca(a,b) for a,b in zip(D.a,D.temp)]; mh=np.array(mh); ma=np.array(ma)
for q_,c in (('UA',mh=='UA'),('Adidas',mh=='AD'),('UA o Adidas',mh!='otra')):
    s=c&(mh!=ma)&~N&ok
    for t,u in (('local','uH'),('Menos','uM')): pr(1,f'balón {q_} y visitante de otra marca → {t}',s,u)
# 2 suerte
for w in ('su_t','su_5'):
    df=(D['h_'+w]-D['a_'+w]).values; su=(D['h_'+w]+D['a_'+w]).values
    for p in (.1,.05):
        pr(2,f'{w} contra el afortunado {p:.0%}',cola(np.abs(df),p,True),np.where(df>0,D.uA,D.uH)); pr(2,f'{w} suma alta {p:.0%} → Más',cola(su,p,True),'uO'); pr(2,f'{w} suma baja {p:.0%} → Menos',cola(su,p,False),'uM')
# 3 pista con el tiro
kn=[a if b else None for a,b in zip(sv,N)]; kc=[None if b else a for a,b in zip(sv,N)]
for c in ('x3','xf','xt'):
    p=memo(kn,(D['h_'+c]+D['a_'+c]).values,730,10); pr(3,f'neutral, memoria {c} baja → Menos',cola(p,.1,False,N),'uM'); pr(3,f'neutral, memoria {c} alta → Más',cola(p,.1,True,N),'uO')
    p=memo(kc,D['a_'+c].values,730,20); pr(3,f'casa, visitantes {c} bajo → local',cola(p,.1,False,~N),'uH'); pr(3,f'casa, visitantes {c} bajo → Menos',cola(p,.1,False,~N),'uM')
# 4 triple
s3=np.fmin(D.h_r3,D.a_r3).where(D.h_r3.notna()&D.a_r3.notna()).values; d3=(D.h_r3-D.a_r3).values; gr=(D.afo>=15000).values
for t,b in (('neutral',N),('neutral grande',N&gr),('2+ días seguidos',(np.fmax(D.h_seg,D.a_seg)>=1).values)): pr(4,f'los dos tiran de tres, {t} → Menos',(lambda b:lambda x:cola(s3,.2,True)(x)&b)(b),'uM')
for t,b in (('neutral',N),('neutral grande',N&gr)): pr(4,f'contra el más dependiente, {t}',(lambda b:lambda x:cola(np.abs(d3),.2,True)(x)&b)(b),np.where(d3>0,D.uA,D.uH))
# 5 primera vez
con=D.conf.astype(bool).values&~N&(D.temp>=2011).values; s=con&(D.a_ult>1825).values&ok
pr(5,'visitante sin jugar allí en 5 años, conferencia → local',s,'uH'); pr(5,'ídem → Menos',s,'uM')
hr,ar=(D.h_ult<=4).values,(D.a_ult<=4).values; s=N&(hr!=ar)&ok; pr(5,'neutral: a favor del que ya jugó allí',s,np.where(hr,D.uH,D.uA)); pr(5,'neutral: en contra del que ya jugó allí',s,np.where(hr,D.uA,D.uH))
s=N&(D.h_ult>9000).values&(D.a_ult>9000).values&(D.temp>=2010).values&ok; pr(5,'neutral: ninguno ha jugado nunca allí → Menos',s,'uM'); pr(5,'ídem → Más',s,'uO')
# 6 casa que no es la suya
s=~N&D.h_hab.notna().values&np.array([a!=b for a,b in zip(sv,D.h_hab)])&(D.h_nue!=1).values&ok
pr(6,'local fuera de su pista habitual → en contra',s,'uA'); pr(6,'ídem → Menos',s,'uM'); pr(6,'ídem → Más',s,'uO')
s=~N&(D.h_nue==1).values&ok; pr(6,'primera temporada en pabellón nuevo → en contra',s,'uA'); pr(6,'ídem → Menos',s,'uM')
# 7 desgaste
par=[f'{t}|{min(a,b)}|{max(a,b)}' for t,a,b in zip(D.temp,D.h,D.a)]; D['nv']=pd.Series(par).groupby(par).cumcount(); pm=memo(sv,D.z.values,730,10)
def anos(vm=730): pass
of=[[y for y in x.split('|') if y] if isinstance(x,str) else [] for x in D.ofic]; med=D.groupby('temp').h_fta.transform('mean')*2
ft=(D.h_fta+D.a_fta).where(D.h_fga>=25); xf=(ft-(D.temp.map((lg.fta).div(D.groupby('temp').h_fta.count())*2).shift(0))).values
# tendencia de tiros libres del trío (días anteriores), partidos en 3 días, memoria de 10 días
R={}; tr=np.full(n,np.nan); can=np.full(n,np.nan); ayer=np.zeros(n,bool); z10=np.full(n,np.nan); ev=np.full(n,np.nan); zz=D.z.values; i=0; sd=sv
base_ft={}  # media corrida de liga por temporada
while i<n:
    j=i
    while j<n and dia[j]==dia[i]: j+=1
    for r in range(i,j):
        o=of[r][:3]
        if len(o)>=2:
            h=[R.get(x,[]) for x in o]
            if min(map(len,h))>=15: tr[r]=np.mean([sum(y[1] for y in x)/(len(x)+20) for x in h])
            if len(o)==3 and min(map(len,h))>=5:
                can[r]=sum(sum(1 for y in x[-4:] if dia[i]-y[0]<=3) for x in h); ayer[r]=all(x[-1][0]==dia[i]-1 for x in h)
            a=[y[2] for x in h for y in x[-12:] if dia[i]-y[0]<=10 and y[2]==y[2]]; z10[r]=sum(a)/(len(a)+6) if len(a)>=4 else np.nan
            a=[y[2] for x in h for y in x[-12:] if dia[i]-y[0]<=10 and y[2]==y[2] and y[3]==sd[r] and sd[r]]; ev[r]=sum(a)/(len(a)+3) if len(a)>=1 else np.nan
    for r in range(i,j):
        b=base_ft.setdefault(D.temp.values[r],[0,0])
        x=ft.values[r]-b[0]/b[1] if b[1]>=50 and ft.values[r]==ft.values[r] else np.nan
        for y in of[r][:3]: 
            H_=R.setdefault(y,[]); H_.append((dia[i],0 if x!=x else x,zz[r],sd[r]))
    for r in range(i,j):
        if ft.values[r]==ft.values[r]: b=base_ft[D.temp.values[r]]; b[0]+=ft.values[r]; b[1]+=1
    i=j
D['tr']=tr; bajo=tr<=np.nanmedian(tr[f==1]); neg=pm<0
t3v=(D.nv>=2).values&ok; d3d=(np.fmax(D.h_seg,D.a_seg)>=2).values&ok
for t,s in (('tercer partido entre los mismos',t3v),('tercer día seguido',d3d)):
    pr(7,t+' → Menos',s,'uM'); pr(7,t+' → Más',s,'uO'); pr(7,t+' y trío que pita poco → Menos',s&bajo,'uM'); pr(7,t+' y pista que resta → Menos',s&neg,'uM')
# 8 árbitros, otra cara
for t,u in (('Menos','uM'),('Más','uO')): pr(8,f'trío cansado (3 días) 10 % → {t}',cola(can,.1,True),u)
for t,u in (('Menos','uM'),('Más','uO')): pr(8,f'los tres pitaron ayer → {t}',ayer&ok,u)
pr(8,'trío con 10 días de pocos puntos → Menos',cola(z10,.1,False),'uM'); pr(8,'mismo oficial y misma pista en 10 días, pocos puntos → Menos',cola(ev,.1,False),'uM')
# 9 banquillo
sb=(D.h_b6+D.a_b6).values; db=(D.h_b6-D.a_b6).values; ay=(np.fmax(D.h_seg,D.a_seg)>=1).values; am=(np.fmin(D.h_seg,D.a_seg)>=1).values
pr(9,'jugaron ayer, los dos con banquillo corto → Menos',lambda x:cola(sb,.2,True)(x)&ay,'uM'); pr(9,'ídem → Más',lambda x:cola(sb,.2,True)(x)&ay,'uO')
pr(9,'los dos jugaron ayer, contra el de banquillo más corto',lambda x:cola(np.abs(db),.2,True)(x)&am,np.where(db>0,D.uA,D.uH)); pr(9,'ídem, a favor',lambda x:cola(np.abs(db),.2,True)(x)&am,np.where(db>0,D.uH,D.uA))
# 10 académico
s=((mes==12)&dm.between(8,20)).values&(D.h_des>=5).values&(D.a_des>=5).values&ok; pr(10,'exámenes → Menos',s,'uM'); pr(10,'exámenes → Más',s,'uO'); pr(10,'exámenes → contra el favorito',s,np.where(D.sp<0,D.uA,D.uH))
s=(((mes==12)&(dm>=20))|((mes==1)&(dm<=8))).values&~N&ok; pr(10,'sin estudiantes → visitante',s,'uA'); pr(10,'sin estudiantes → local',s,'uH'); pr(10,'sin estudiantes → Menos',s,'uM')
# 11 último en casa
s=~N&D.conf.astype(bool).values&((mes==2)&(dm>=18)|(mes==3)&(dm<=12)).values; u=D[s].groupby(['h','temp']).tail(1).index; s=np.isin(D.index,u)&ok
for t,u in (('local','uH'),('visitante','uA'),('Menos','uM'),('Más','uO')): pr(11,f'último partido en casa → {t}',s,u)
# 13 memoria corta
p=memo(kn,D.z.values,5,3); pr(13,'neutral, memoria de 5 días baja → Menos',cola(p,.1,False,N),'uM'); pr(13,'neutral, memoria de 5 días alta → Más',cola(p,.1,True,N),'uO')
p=memo(sv,D.z.values,20,5); pr(13,'todas, memoria de 20 días baja → Menos',cola(p,.1,False),'uM'); pr(13,'todas, memoria de 20 días alta → Más',cola(p,.1,True),'uO')
# 14 falsa neutral
a=(D.h_casa_est==D.est).values&D.est.notna().values; b=(D.a_casa_est==D.est).values&D.est.notna().values; s=N&(a!=b)&ok; pr(14,'neutral: a favor del que juega en su estado',s,np.where(a,D.uH,D.uA)); pr(14,'ídem, en contra',s,np.where(a,D.uA,D.uH))
# 12 segunda parte
import glob
H2={}
for x in sorted(glob.glob(sys.argv[3]+'/ncaa-basketball-*.xlsx')):
    y=pd.read_excel(x); y0=int(os.path.basename(x)[16:20]); nu=lambda c:pd.to_numeric(y[c],errors='coerce')
    y['Date']=nu('Date'); y['F']=nu('Final'); y['h2']=nu('2H'); v=y.values
    for i in range(0,len(y)-1,2):
        a,b=y.iloc[i],y.iloc[i+1]; d=a['Date']
        if d!=d or a.F!=a.F or b.F!=b.F: continue
        d=int(d); an=y0 if d//100>=9 else y0+1; H2.setdefault((f'{an}-{d//100:02d}-{d%100:02d}',frozenset((int(a.F),int(b.F)))),[]).append(np.nanmax([a.h2,b.h2]) if not (a.h2!=a.h2 and b.h2!=b.h2) else np.nan)
cl=[(d.strftime('%Y-%m-%d'),frozenset((int(a),int(b)))) for d,a,b in zip(D.fecha,D.ph,D.pa)]; cn=pd.Series(cl).value_counts()
h2=np.array([H2[c][0] if c in H2 and len(H2[c])==1 and cn[c]==1 else np.nan for c in cl]); h2=np.where((h2>=45)&(h2<=110),h2,np.nan)
r2=(D.pts-D.m1).values; u2=np.where(np.isnan(h2),np.nan,np.where(r2<h2,.909,np.where(r2>h2,-1.,0))); f2=np.where(D.temp<=2012,1,np.where(D.temp<=2016,2,3)); print('con línea de 2.ª parte',int((~np.isnan(h2)).sum()),'Menos a ciegas',tx(inf(u2[f2<3])))
pn=memo(kn,D.z.values,730,10); ver=ok&~np.isnan(h2)
for t,p,b in (('neutral',pn,N),('todas',pm,ok)):
    pr(12,f'pista que resta ({t}) → Menos en la 2.ª parte',(lambda p,b:lambda x:(lambda u:ver&b&(p<=u))(np.nanquantile(p[b&ok&(f2<=x)],.1)))(p,b),u2,f2)
# 15 apertura frente a cierre (informativo; hasta 2019-20)
s=N&ok&(pn<=-3.19)&D.too.notna().values&(f<3); ua=np.where(D.pts<D.too,.909,np.where(D.pts>D.too,-1.,0)); uc=np.where(D.pts<D.to,.909,np.where(D.pts>D.to,-1.,0)); print('15 pista aprobada, línea de apertura',tx(inf(ua[s])),'| de cierre',tx(inf(uc[s])),'| cierre − apertura',round((D.to-D.too)[s].mean(),2))
print('variantes',len(V),'pasan',sum(V))
if CIEGO and G_: pd.to_pickle(dict(sel={k:v[0] for k,v in G_.items()},id=D.id.values),os.environ['SALIDA_SEL'])
