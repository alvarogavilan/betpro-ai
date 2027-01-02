import json,pandas as pd
R=json.load(open('sal/todo.json')); R.sort(key=lambda r:r['enviado'])
T={}
for f in('mbb_2027','nba_2027'):
    g=pd.read_parquet(f'dl/hoop/{f}.parquet')
    for _,r in g[g.status_type_completed==True].iterrows(): T[str(r.game_id)]=(int(r.home_score),int(r.away_score),str(r.date),r.home_display_name,r.away_display_name)
n=pd.read_csv('dl/nfl/games.csv'); n=n[n.season==2026]
N={str(int(r.espn)):r for _,r in n.iterrows() if r.espn==r.espn}
print('nfl con marcador',n.home_score.notna().sum())
ok=mal=0
for r in R:
    if r['tipo'] not in('ncaab','descanso','nfl','nba') or r['estado']=='pendiente': continue
    x=r['resolver']; 
    if r['tipo']=='nfl':
        q=N.get(str(x['evento'])); 
        if q is None or q.home_score!=q.home_score: print('sin dato',r['partido']); continue
        h,a=int(q.home_score),int(q.away_score); ex=f'cierre {q.total_line} cuota under {q.under_odds} viento {q.wind} techo {q.roof} estadio {q.stadium} {q.location} hora {q.gameday} {q.gametime}'
    elif r['tipo']=='nba':
        c=[v for v in T.values() if v[3].split()[-1]==x['home'].split()[-1] and v[4].split()[-1]==x['away'].split()[-1] and v[2][:10] in(r['inicio'][:10],)]
        if not c: print('sin dato',r['partido']); continue
        h,a=c[0][:2]; ex=''
    else:
        if str(x['evento']) not in T: print('sin dato',r['partido'],r['enviado']); continue
        h,a=T[str(x['evento'])][:2]; ex=''
    tot=h+a; lado='O' if 'Más' in r['seleccion'] else 'U'; L=x['linea']; e='nula' if tot==L else 'ganada' if (tot>L)==(lado=='O') else 'perdida'
    if e==r['estado'] and r['marcador']==f'{h}-{a}': ok+=1
    else: mal+=1; print('DISCREPA',r['partido'],r['marcador'],h,a,r['estado'],e)
    if ex: print(r['partido'][:45],L,f'tot {tot}',e,ex)
print(ok,mal)
