"""Une todo lo bajado en una sola tabla: una línea previa por partido. Uso: base.py <carpeta datos> <games.csv nflverse> <salida.pkl>
Casa elegida: la primera de PREF que traiga la cuota; nunca «Live». Fútbol: resultado a los 90 minutos (dos primeras partes)."""
import gzip,json,sys,glob,os,collections
import pandas as pd, numpy as np
DIR,NFL,OUT=sys.argv[1:4]
PREF=['ESPN BET','ESPN Bet','DraftKings','Bet365','Bet 365','DraftKings (old)','Unibet','BetfairSportsbook','FanDuel','consensus','Consensus','Westgate']
OPIN={'teamrankings','numberfire','accuscore','accuScore','TeamRankings','numberFire'}
C=collections.Counter(); PP=collections.Counter()
def num(x):
    try: x=float(str(x).replace('EVEN','100').replace('+','')); return x if np.isfinite(x) else np.nan
    except Exception: return np.nan
def dec(a):
    a=num(a)
    if not a==a or abs(a)<100: return np.nan
    return 1+(a/100 if a>0 else 100/-a)
def elige(od,k):
    v=[x for x in od if x.get('c') and 'live' not in x['c'].lower() and x['c'] not in OPIN and x.get(k)==x.get(k) and x.get(k) is not None]
    return min(v,key=lambda x:(PREF.index(x['c']) if x['c'] in PREF else 99)) if v else None
def fila(l,dep,id,t,tipo,hid,aid,hn,an,ph,pa,ven,ciu,neu,arb,od,**k):
    a=elige(od,'to'); b=elige(od,'sp'); c=elige(od,'ml'); 
    if not(a or b or c): return None
    r=dict(liga=l,dep=dep,id=id,t=t,tipo=tipo,h=hid,a=aid,hn=hn,an=an,ph=ph,pa=pa,ven=ven,ciu=ciu,neu=bool(neu),arb=arb,**k)
    if a: r.update(to=a['to'],qo=a['qo'],qu=a['qu'],cto=a['c'],toap=a.get('toap'),nto=sum(1 for x in od if x.get('to')==x.get('to') and x.get('to') is not None))
    if b: r.update(sp=b['sp'],qh=b['qh'],qa=b['qa'],csp=b['c'])
    if c: r.update(mh=c['ml'],mx=c.get('mx',np.nan),ma=c['ma'],cml=c['c'])
    return r
def core(it):
    o=[]
    for x in it or []:
        h,a=x.get('homeTeamOdds') or {},x.get('awayTeamOdds') or {}
        o.append(dict(c=(x.get('provider') or {}).get('name'),to=num(x.get('overUnder')),qo=dec(x.get('overOdds')),qu=dec(x.get('underOdds')),sp=num(x.get('spread')),qh=dec(h.get('spreadOdds')),qa=dec(a.get('spreadOdds')),ml=dec(h.get('moneyLine')),ma=dec(a.get('moneyLine')),toap=num((((x.get('open') or {}).get('total')) or {}).get('american'))))
    return o
F=[]   # ojo: en béisbol universitario ESPN da los lados de la cuota cambiados (corr. −0,34 con el resultado); aquí se giran
def lee(f):
    try:
        for l in gzip.open(f,'rt'):
            try: yield json.loads(l)
            except ValueError: C['roto']+=1
    except EOFError: print('OJO fichero cortado',f)
for f in sorted(glob.glob(DIR+'/us/*.gz')):
    b=os.path.basename(f); 
    if b.startswith('beisuni__') and '2023' not in b: continue
    for r in lee(f):
        if 'beisuni' in b:
            e=r['eq']; od=[dict(c=x['c'],to=num(x['to']),qo=dec(x['qo']),qu=dec(x['qu']),sp=-num(x['sp']),qh=np.nan,qa=np.nan,ml=dec(x['ma']),ma=dec(x['mh'])) for x in r['od']]; s=r.get('sede') or {}
            F.append(fila('college-baseball','baseball',r['id'],r['t'],2,e['home']['id'],e['away']['id'],e['home']['nom'],e['away']['nom'],num(e['home']['pts']),num(e['away']['pts']),s.get('id') or 'casa'+e['home']['id'],(s.get('address') or {}).get('city'),r.get('neu'),[],od,per=r.get('per'))); continue
        l='college-football' if b.startswith('ncaaf') else b.split('_')[3]; e=r['eq']; h,a=e.get('home'),e.get('away')
        if not h or not a: continue
        s=r.get('sede') or {}; pre='-pretemporada' if r.get('tipo')==1 and l in('nba','wnba') else ''
        cu=[x for x in core(r.get('core') or r.get('pc')) if not(l=='ncaaw' and x['c']=='Westgate')]   # Westgate en femenino: líneas de otro partido (−13 puntos, lados al revés)
        F.append(fila(l+pre,'football' if 'foot' in l else 'basketball',r['id'],r['fecha'],r.get('tipo'),h['id'],a['id'],h['nom'],a['nom'],num(h['pts']),num(a['pts']),s.get('id') or s.get('nom'),s.get('ciudad'),r.get('neutral'),[o['n'] for o in r.get('ofic') or [] if o.get('n')],cu,per=len(h.get('lin') or [])))
for f in sorted(glob.glob(DIR+'/ligas/*.gz')):
    for r in lee(f):
        h,a=r['eq'].get('home'),r['eq'].get('away')
        if not h or not a: C['sin equipos']+=1; continue
        l=r['l']; ph,pa=num(h['pts']),num(a['pts'])
        if r['s']=='soccer':
            if r['st'] not in('STATUS_FULL_TIME','STATUS_FINAL','STATUS_FINAL_AET','STATUS_FINAL_PEN'): C[r['st']]+=1; continue
            if r['st'] in('STATUS_FINAL_AET','STATUS_FINAL_PEN') :
                if len(h['lin'])<2 or len(a['lin'])<2: C['prórroga sin partes']+=1; PP[l]+=1; continue
                ph,pa=sum(map(num,h['lin'][:2])),sum(map(num,a['lin'][:2]))
        elif 'POSTPONED' in r['st'] or 'CANCEL' in r['st'] or 'SUSPEND' in r['st']: C[r['st']]+=1; continue
        od=[dict(c=x['c'],to=num(x['to']),qo=dec(x['qo']),qu=dec(x['qu']),sp=num(x['sp']),qh=dec(x['h'].get('so')),qa=dec(x['a'].get('so')),ml=dec(x['h'].get('ml')),mx=dec(x['em']),ma=dec(x['a'].get('ml')),toap=num((x.get('ap') or {}).get('total'))) for x in r['od']]
        if l=='mlb' and r.get('tipo')==1: l='mlb-primavera'
        if l=='nhl' and r.get('tipo')==1: l='nhl-pretemporada'
        arb=[n for n,p in r.get('arb') or [] if n and (r['s']!='soccer' or p in(None,'Referee'))]
        F.append(fila(l,r['s'],r['id'],r['t'],r.get('tipo'),h['id'],a['id'],h['nom'],a['nom'],ph,pa,r.get('v') or r.get('vn'),r.get('vc'),r.get('neu'),arb,od,per=r.get('per')))
for f in sorted(glob.glob(DIR+'/verano/*.gz')):
    for r in lee(f):
        h,a=r['eq'].get('home'),r['eq'].get('away')
        if not h or not a or not r.get('od'): continue
        ph,pa=num(h['g']),num(a['g'])
        if r['est'] in('STATUS_FINAL_AET','STATUS_FINAL_PEN'):
            if len(h['lin'])<2 or len(a['lin'])<2: continue
            ph,pa=sum(map(num,h['lin'][:2])),sum(map(num,a['lin'][:2]))
        elif r['est'] not in('STATUS_FULL_TIME','STATUS_FINAL'): C[r['est']]+=1; continue
        s=r.get('sede') or {}; od=[dict(c=x['c'],to=num(x['to']),qo=dec(x['qo']),qu=dec(x['qu']),sp=num(x['sp']),qh=dec(x['qh']),qa=dec(x['qa']),ml=dec(x['mh']),mx=dec(x['md']),ma=dec(x['ma']),toap=num((x.get('open') or {}).get('to'))) for x in r['od']]
        F.append(fila(r['l'],'soccer',r['id'],r['t'],None,h['id'],a['id'],h['nom'],a['nom'],ph,pa,s.get('id') or s.get('fullName'),(s.get('address') or {}).get('city'),r.get('neu'),r.get('arb') or [],od))
g=pd.read_csv(NFL,low_memory=False); g=g[g.result.notna()&g.total_line.notna()&(g.season>=2006)]
for r in g.itertuples():
    F.append(dict(liga='nfl',dep='football',id=r.game_id,t=f'{r.gameday}T18:00Z',tipo=2,h=r.home_team,a=r.away_team,hn=r.home_team,an=r.away_team,ph=r.home_score,pa=r.away_score,ven=r.stadium_id,ciu=None,neu=r.location=='Neutral',arb=[r.referee] if isinstance(r.referee,str) else [],to=r.total_line,qo=dec(r.over_odds),qu=dec(r.under_odds),sp=-r.spread_line,qh=dec(r.home_spread_odds),qa=dec(r.away_spread_odds),mh=dec(r.home_moneyline),ma=dec(r.away_moneyline),mx=np.nan,cto='nflverse'))
D=pd.DataFrame([x for x in F if x]); D['t']=pd.to_datetime(D.t,utc=True,format='ISO8601'); D=D.dropna(subset=['ph','pa']).drop_duplicates(['liga','id']).sort_values('t').reset_index(drop=True); D['d']=(D.t-pd.Timedelta(hours=9)).dt.strftime('%Y-%m-%d')
# líneas imposibles fuera (errores de la fuente)
LIM=dict(soccer=(.5,7.5),hockey=(4,9.5),baseball=(5,30),basketball=(90,280),football=(25,95)); lo=D.dep.map(lambda d:LIM.get(d,(0,999))[0]); hi=D.dep.map(lambda d:LIM.get(d,(0,999))[1]); m=D.to.notna()&((D.to<lo)|(D.to>hi)); print('totales imposibles',int(m.sum()),D[m].groupby('liga').size().sort_values().tail(6).to_dict()); D.loc[m,['to','qo','qu']]=np.nan
n=D.groupby('liga').size(); D['perd']=D.liga.map(lambda l:PP[l]/(n[l]+PP[l])); print('prórrogas perdidas',{l:(k,round(k/(n.get(l,0)+k),3)) for l,k in PP.most_common()}); D.to_pickle(OUT); print(len(D),dict(C)); print(D.groupby('liga').agg(n=('id','size'),desde=('d','min'),to=('to','count'),qo=('qo','count'),sp=('sp','count'),ml=('mh','count')).sort_values('n').tail(25).to_string())

# comprobación de lados: la cuota del local tiene que ir con las victorias del local
D['w']=(D.ph>D.pa)*1.; D['p']=1/D.mh
for (l,c),g in D[D.mh.notna()].groupby(['liga','cml']):
    if len(g)>=60 and g.p.corr(g.w)<.05: print('OJO lados',l,c,len(g),round(g.p.corr(g.w),3))
g=D[D.to.notna()&(D.to>0)]; m=g.groupby('liga').agg(n=('to','size'),tot=('to','mean')); m['real']=(g.ph+g.pa).groupby(g.liga).mean(); print('totales con descuadre\n',m[(m.tot-m.real).abs()/m.tot>.15].to_string()); print('repetidos por fecha y equipos',int(D.duplicated(['liga','d','h','a']).sum()))
