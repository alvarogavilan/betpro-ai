import numpy as np,pandas as pd
D='/home/user/ag_datos/tarj_cuando/'; MS=[60,65,70,75,80,85]; POS=['CEN','LAT','MCD','MC','EXT','DEL','POR']
def umbrales(l,s):
    if l=='GB1': return (5,) if s>=2018 else ()
    if l=='IT1': return (4,8,12) if s<=2014 else (5,10,14,17,19)
    return (5,9,12,14) if l=='PO1' else (5,10,15)
def carga():
    J=pd.read_pickle(D+'J.pkl'); u={(l,s):umbrales(l,s) for l in J.competition_id.unique() for s in J.season.unique()}
    a=np.zeros(len(J),int)
    for (l,s),t in u.items():
        k=((J.competition_id==l)&(J.season==s)).values; a[k]=J.lleva.values[k][:,None].__eq__(np.array([x-1 for x in t] or [-9])[None,:]).any(1)
    a[((J.competition_id=='GB1')&(J.jor>19)).values]=0; J['una']=a; J['valida']=~((J.competition_id=='GB1')&(J.season<2018)|(J.competition_id=='GB1')&(J.jor>19)); J['top']=J.mrk<4
    fa,gr1,gr2=J.q1>=.5,J.rk1<4,J.rk2<4; de1,de2=J.d1==1,J.d2==1; bg1=gr1|de1; s1=J.f1.notna(); mes=J.f1.dt.month*100+J.f1.dt.day; inv=(mes>=1210)|(mes<=110); pa=(J.paron>=12)&(J.paron<900); noB=J.competition_id!='BE1'
    C={'C0 cualquiera':s1|~s1,'C1 sig fácil, después grande':fa&gr2,'C2 sig fácil, después grande o derbi':fa&(gr2|de2),'C3 sig no grande y Europa a ≤4 días':s1&~bg1&(J.eur==1),'C4 sig no grande y final o semi ≤10 días':s1&~bg1&(J.fin==1),'C5a pierde el último antes de Navidad':s1&pa&inv,'C5b pierde el último antes de otro parón':s1&pa&~inv,'C5c pierde el último de la temporada':s1&noB&(J.paron>=900),'C6 siguiente grande o derbi':s1&bg1,'C7 sig fácil, después normal':fa&J.f2.notna()&~gr2&~de2,'C8 sin siguiente partido':~s1&noB}
    C['C9 le conviene (C1-C4)']=C['C1 sig fácil, después grande']|C['C2 sig fácil, después grande o derbi']|C['C3 sig no grande y Europa a ≤4 días']|C['C4 sig no grande y final o semi ≤10 días']
    for k,v in C.items(): J[k.split()[0]]=v.values
    J['dif_el']=(J.el-J.er)/100; J['adif']=J.dif_el.abs(); J['ltar'],J['lprov']=np.log(J.tar),np.log(J.prov); J['jo']=J.jor/38; J['exc']=J.lleva-.17*J.jor; J['ed']=(J.edad-26)/5; J['ed2']=J.ed**2
    for p in POS[1:]: J['p_'+p]=(J.pos==p).astype(float)
    return J,C
PRE=['tasa','rec']+['p_'+p for p in POS[1:]]+['cap','ed','ed2','casa','dif_el','adif','arb','ltar','lprov','niv','jo','exc','ag','derbi']
VIV=['m3','m2','m1','e1','e2','e3','ta','tr','ra','rr','camb','sup','supm','por_gana','niv_t']
def cuenta(ev,J,m,riv=False):
    s=ev[ev.minute<=m].groupby(['game_id','club_id']).size(); return s.reindex(pd.MultiIndex.from_arrays([J.game_id,J.riv if riv else J.club]),fill_value=0).values
def foto(J,m,go,ta,ca,retraso=0):
    """Quién está en el campo y sin tarjeta al acabar el minuto m, y el estado que se ve en ese momento."""
    k=((J.tit==1)|(J.ent<=m))&~(J.sal<=m)&~(J.ymin<=m)&~(J.rmin<=m)&~((J.y==1)&~(J.ymin>0)); F=J[k].copy(); F['m']=m; F['ok']=(F.ymin>m+retraso).astype(int)
    if retraso: F.loc[F.ymin<=m+retraso,'ok']=0
    F['gd']=cuenta(go,F,m)-cuenta(go,F,m,True); g=F.gd.clip(-3,3)
    for n,v in(('m3',-3),('m2',-2),('m1',-1),('e1',1),('e2',2),('e3',3)): F[n]=(g==v).astype(float)
    am,ro=ta[ta.am&~ta.seg],ta[ta.seg|ta.roja]; F['ta'],F['tr'],F['ra'],F['rr']=cuenta(am,F,m),cuenta(am,F,m,True),cuenta(ro,F,m),cuenta(ro,F,m,True); F['camb']=cuenta(ca,F,m); F['sup']=(F.tit==0).astype(float); F['supm']=F['sup']*(m-F.ent.fillna(m))/30; F['por_gana']=((F.pos=='POR')&(F.gd>0)).astype(float); F['niv_t']=(F.ta+F.tr)/4-1
    return F
def z(y,p,g):
    r=pd.Series(np.asarray(y)-np.asarray(p)).groupby(np.asarray(g)).sum(); return r.sum()/np.sqrt((r**2).sum()) if len(r)>1 else 0.
def tx(a,y='ok',p='p'):
    if len(a)<10: return f'n {len(a)}'
    return f'{a[y].sum()/a[p].sum():.2f} (z {z(a[y],a[p],a.game_id):+.1f}, n {len(a)}, real {a[y].mean()*100:.1f} %, esp {a[p].mean()*100:.1f} %)'
