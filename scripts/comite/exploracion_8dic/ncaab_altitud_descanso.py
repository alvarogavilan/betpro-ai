import glob,re,math,numpy as np,pandas as pd
R=[]
for f in sorted(glob.glob('sbr/ncaa-basketball-*.xlsx')):
    y0=int(re.search(r'(\d{4})-',f).group(1)); d=pd.read_excel(f)
    for i in range(0,len(d)-1,2):
        a,b=d.iloc[i],d.iloc[i+1]
        try:
            md=int(a.Date); fe=pd.Timestamp(y0 if md//100>=7 else y0+1, md//100, md%100)
            ca,cb=float(a.Close),float(b.Close); fa,fb=float(a.Final),float(b.Final)
        except Exception: continue
        if a.VH=='N' and b.VH=='N': neutral=True
        elif a.VH=='V' and b.VH=='H': neutral=False
        else: continue
        if ca>cb: total,spread_fav,fav=ca,cb,'h'   # la cifra pequeña va en el favorito
        else: total,spread_fav,fav=cb,ca,'v'
        if total<90 or spread_fav>45: continue
        lh=-spread_fav if fav=='h' else spread_fav   # línea del local (negativa si favorito)
        R.append(dict(temp=y0,fecha=fe,vis=a.Team,loc=b.Team,pv=fa,ph=fb,linea_l=lh,total=total,neutral=neutral))
D=pd.DataFrame(R).sort_values('fecha').reset_index(drop=True); print('partidos NCAAB', len(D), D.fecha.min().date(), D.fecha.max().date())
m=D.ph-D.pv+D.linea_l   # >0 cubre el local
D['p_local']=np.where(m>0,0.909,np.where(m<0,-1,0.)); D['p_visit']=np.where(m<0,0.909,np.where(m>0,-1,0.))
t=D.ph+D.pv; D['p_over']=np.where(t>D.total,0.909,np.where(t<D.total,-1,0.)); D['p_under']=np.where(t<D.total,0.909,np.where(t>D.total,-1,0.))
# descanso
ult={}; dl=[];dv=[]
for r in D.itertuples():
    dl.append((r.fecha-ult[r.loc]).days if r.loc in ult else 99); dv.append((r.fecha-ult[r.vis]).days if r.vis in ult else 99); ult[r.loc]=ult[r.vis]=r.fecha
D['dl'],D['dv']=dl,dv
ALT=['Colorado','ColoradoState','ColoradoSt','Denver','AirForce','Wyoming','Utah','UtahState','UtahSt','BYU','NewMexico','NorthernColorado','NorthernArizona','WeberState','WeberSt','UtahValley','UtahValleyState','Nevada','MontanaState','MontanaSt','Montana','IdahoState','IdahoSt','SouthernUtah','UNLV','NewMexicoState','NewMexicoSt','UTEP','TexasElPaso']
print('equipos de altitud encontrados:', sorted(set(ALT)&set(D['loc'])))
T=[(D.temp<=2013).values, D.temp.between(2014,2016).values, (D.temp>=2017).values]
def zr(x):
    n=len(x)
    if n<40: return n,float('nan'),0
    return n,100*x.mean(),x.mean()/x.std(ddof=1)*math.sqrt(n)
NF=0;APR=[]
def fam(nom,vs,col):
    global NF; NF+=1; fil=[(et,*[zr(D[col].values[mm.fillna(False).values&tt]) for tt in T]) for et,mm in vs]
    ok=[f for f in fil if f[1][2]>1 and f[2][2]>1]
    best=max(fil,key=lambda f:f[1][2]+f[2][2]); et,tr,el,ci=best
    if ok:
        et,tr,el,ci=max(ok,key=lambda f:f[2][2]); a=ci[1]>0 and ci[2]>1.65
        print(('✅ APRUEBA ' if a else '✗ pasa a ciego ')+f'{nom} «{et}»: entreno {tr[1]:+.1f}% elegir {el[1]:+.1f}% CIEGO {ci[1]:+.1f}% (n {ci[0]}, z {ci[2]:+.2f})')
        if a: APR.append((nom,et))
    else: print(f'   no pasa  {nom} (mejor «{et}»: entreno {tr[1]:+.1f}% z{tr[2]:+.1f}, elegir {el[1]:+.1f}% z{el[2]:+.1f})')
casa=~D.neutral; alt=casa&D['loc'].isin(ALT)
fam('altitud: local de altura cubre',[('todos',alt),('local favorito',alt&(D.linea_l<0)),('local no favorito',alt&(D.linea_l>0)),('dic-feb (conferencia)',alt&D.fecha.dt.month.isin([1,2,3]))],'p_local')
fam('altitud: menos puntos',[('todos',alt)],'p_under'); fam('altitud: más puntos',[('todos',alt)],'p_over')
for c,l in ((1,3),(1,4),(2,4),(2,5)):
    fam(f'descanso: local ≤{c}d vs visitante ≥{l}d → visitante',[('x',casa&(D.dl<=c)&(D.dv>=l)&(D.dv<90))],'p_visit')
    fam(f'descanso: visitante ≤{c}d vs local ≥{l}d → local',[('x',casa&(D.dv<=c)&(D.dl>=l)&(D.dl<90))],'p_local')
    fam(f'descanso: alguno ≤{c}d → menos',[('x',(D.dl<=c)|(D.dv<=c))],'p_under')
    fam(f'descanso: alguno ≤{c}d → más',[('x',(D.dl<=c)|(D.dv<=c))],'p_over')
fam('neutral: menos',[('todos',D.neutral),('marzo',D.neutral&(D.fecha.dt.month==3))],'p_under')
fam('neutral: más',[('todos',D.neutral),('marzo',D.neutral&(D.fecha.dt.month==3))],'p_over')
fam('total alto → menos',[(f'≥{u}',D.total>=u) for u in (150,155,160)],'p_under')
fam('total bajo → más',[(f'≤{u}',D.total<=u) for u in (125,120,115)],'p_over')
fam('gran favorito local → visitante',[(f'local ≤-{u}',casa&(D.linea_l<=-u)) for u in (15,20,25)],'p_visit')
fam('gran favorito visitante → local',[(f'visit ≥{u}',casa&(D.linea_l>=u)) for u in (10,15,20)],'p_local')
fam('noviembre: menos',[('nov',D.fecha.dt.month==11),('nov-dic',D.fecha.dt.month.isin([11,12]))],'p_under')
fam('noviembre: más',[('nov',D.fecha.dt.month==11),('nov-dic',D.fecha.dt.month.isin([11,12]))],'p_over')
print(f'familias {NF}; aprueban {APR or "ninguna"}')
