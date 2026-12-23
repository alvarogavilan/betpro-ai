# Tabla de apuestas AFL/NRL: linea principal de total y handicap por partido + tiempo + contexto
import pandas as pd,numpy as np,sys
E=pd.read_pickle('espn.pkl')
def principal(x,lado,m,pref=''):
    # x: filas del mercado con LINEA (normalizada) y lado A/B; devuelve linea, precio efectivo de A y de B
    b,l='BEST_BACK_PRICE_%d_MIN_PRIOR'%m,'BEST_LAY_PRICE_%d_MIN_PRIOR'%m
    p=x.pivot_table(index=['EVENT_ID','LIN'],columns='LADO',values=[b,l,'IS_WINNER'],aggfunc='first')
    p.columns=[('b' if c[0]==b else 'l' if c[0]==l else 'w')+c[1] for c in p.columns]
    for c in('bA','bB','lA','lB','wA','wB'):
        if c not in p: p[c]=np.nan
    eq=lambda o:o/(o-1)
    p['oA']=np.fmax(p.bA,eq(p.lB)); p['oB']=np.fmax(p.bB,eq(p.lA))
    p=p.dropna(subset=['oA','oB'])
    p['over']=1/p.oA+1/p.oB-1
    p=p[(p.over<=.10)&(p.over>-.02)]; p['wA']=np.where(p.wA+p.wB==1,p.wA,np.nan)
    p['mid']=(1/p.oA/(1/p.oA+1/p.oB)-.5).abs()
    p=p[p.mid<=.08].reset_index().sort_values('mid').drop_duplicates('EVENT_ID')
    return p[['EVENT_ID','LIN','oA','oB','wA','over']].set_index('EVENT_ID')
N={'Adelaide':'Adelaide Crows','Brisbane':'Brisbane Lions','GWS':'GWS GIANTS','Geelong':'Geelong Cats','Gold Coast':'Gold Coast SUNS','Sydney':'Sydney Swans','West Coast':'West Coast Eagles'}
def norm(lg,t):
    t=str(t)
    if lg=='AFL': return N.get(t,t)
    for k,v in (('Brisbane','Broncos'),('Canberra','Raiders'),('Canterbury','Bulldogs'),('Cronulla','Sharks'),('Dolphins','Dolphins'),('Gold Coast','Titans'),('St George','Dragons'),('Illa','Dragons'),('Manly','Sea Eagles'),('Melbourne','Storm'),('New Zealand','Warriors'),('Newcastle','Knights'),('North Q','Cowboys'),('Parramatta','Eels'),('Penrith','Panthers'),('South Syd','Rabbitohs'),('Sydney','Roosters'),('Wests','Wests Tigers'),('Queensland','Queensland'),('New South','New South Wales')):
        if t.startswith(k): return v
    return t
out=[]
for lg in('AFL','NRL','AFLW'):
    D=pd.read_pickle(lg+'.pkl')
    D['MT']=D.MARKET_NAME.map({'Total Points':'COMBINED_TOTAL','Handicap':'HANDICAP','Match Odds':'MATCH_ODDS','Head To Head':'MATCH_ODDS'}); base=D[D.MT.notna()]
    ev=base.groupby('EVENT_ID').agg(fecha=('fecha','first'),h=('HOME_TEAM','first'),a=('AWAY_TEAM','first'),gh=('HOME_SCORE','first'),ga=('AWAY_SCORE','first'),anio=('anio','first'))
    ev['h']=[norm(lg,x) for x in ev.h]; ev['a']=[norm(lg,x) for x in ev.a]
    for m in(1,60):
        t=D[D.MT=='COMBINED_TOTAL'].copy(); t['LIN']=t.HANDICAP; t['LADO']=t.RUNNER_NAME.map({'Over':'A','Under':'B'}); t=t[t.LIN%1==.5]
        ev=ev.join(principal(t,0,m).add_prefix(f't{m}_'))
        t=D[D.MT=='HANDICAP'].copy(); H=t.RUNNER_NAME==t.HOME_TEAM
        pm=t.apply(lambda r:0,axis=1) if 0 else None
        nm=t.RUNNER_NAME.astype(str).map(lambda x:norm(lg,x)); hh=t.HOME_TEAM.map(lambda x:norm(lg,x)); aa=t.AWAY_TEAM.map(lambda x:norm(lg,x))
        t['LADO']=np.where(nm==hh,'A',np.where(nm==aa,'B',None)); t=t[t.LADO.notna()]
        t['LIN']=np.where(t.LADO=='A',t.HANDICAP,-t.HANDICAP); t=t[t.LIN%1==.5]
        ev=ev.join(principal(t,0,m).add_prefix(f'h{m}_'))
    o=D[D.MT=='MATCH_ODDS'].copy(); o['n']=o.RUNNER_NAME.astype(str).map(lambda x:norm(lg,x)); o=o.join(ev[['h','a']],on='EVENT_ID')
    for s in 'ha':
        q=o[o.n==o[s]].drop_duplicates('EVENT_ID').set_index('EVENT_ID'); ev['mo_'+s]=q.BEST_BACK_PRICE_1_MIN_PRIOR; ev['mol_'+s]=q.BEST_LAY_PRICE_1_MIN_PRIOR; ev['mw_'+s]=q.IS_WINNER
    ev['lg']=lg; ev=ev.reset_index()
    if lg!='AFLW':
        e=E[E.lg==lg.lower()].copy(); r=[]
        ix={}
        for i,x in enumerate(e.itertuples()): ix.setdefault((x.local,x.vis),[]).append(x); ix.setdefault((x.vis,x.local),[]).append(x)
        for x in ev.itertuples():
            c=[y for y in ix.get((x.h,x.a),[]) if abs((pd.Timestamp(x.fecha,tz='UTC')-pd.Timestamp(y.ko)).total_seconds())<2.2*86400]
            r.append(c[0]._asdict() if c else {})
        q=pd.DataFrame(r); 
        for c in('ko','local','gl','gv','sede','techo','viento','lluvia','previa','temp','km','hloc'): ev[c]=q[c].values
    # liquidacion: marcador (contrastado con ESPN si hay) ; si no hay acuerdo, IS_WINNER si es coherente; si no, fuera
    ok=(ev.gh+ev.ga==ev.gl+ev.gv) if lg!='AFLW' else pd.Series(False,index=ev.index)
    tt=ev.gh+ev.ga; mm=ev.gh-ev.ga
    for m in(1,60):
        s1=(tt>ev[f't{m}_LIN']).astype(float).where(ev[f't{m}_LIN'].notna()&tt.notna()); s2=(mm+ev[f'h{m}_LIN']>0).astype(float).where(ev[f'h{m}_LIN'].notna()&mm.notna())
        for c,z in((f't{m}_wA',s1),(f'h{m}_wA',s2)):
            w=ev[c]; ev[c+'_raw']=w; ev[c]=np.where(ok,z,np.where(w.notna(),w,z))
    print(' liquidado ESPN',ok.mean())
    out.append(ev)
    print(lg,len(ev),ev.count()[['t1_LIN','t60_LIN','h1_LIN','h60_LIN','mo_h']].to_dict(),'cruce',ev.get('ko',pd.Series(dtype=float)).notna().sum(),'tiempo',ev.get('viento',pd.Series(dtype=float)).notna().sum())
    if lg!='AFLW':
        c=ev[ev.ko.notna()]; print(' marcador coincide',((c.gh+c.ga)==(c.gl+c.gv)).mean())
    tt=ev.gh+ev.ga; k=ev.t1_wA_raw.notna(); print(' ganador total coherente',((tt>ev.t1_LIN)[k]==(ev.t1_wA_raw[k]==1)).mean(),' hcp',(((ev.gh-ev.ga+ev.h1_LIN)>0)[ev.h1_wA_raw.notna()]==(ev.h1_wA_raw[ev.h1_wA_raw.notna()]==1)).mean(),'margen mediano',ev.t1_over.median(),ev.h1_over.median())
pd.concat(out,ignore_index=True).to_pickle('lin.pkl')
