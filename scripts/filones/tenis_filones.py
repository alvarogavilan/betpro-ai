# Análisis de patrones de tenis (walk-forward: perfiles hasta 2025-12-01, prueba dic 2025 - jun 2026).
# Datos: copia de Jeff Sackmann en Hugging Face (CC BY-NC-SA 4.0). Uso: python3 tenis_filones.py (CSV en /tmp/claude-0/tenis).
import csv, glob, math, collections, json
rows=[]
files={'atp_matches_2025.csv':('ATP','tour'),'atp_matches_2026.csv':('ATP','tour'),'atp_matches_qual_chall_2025.csv':('ATP','challenger'),'atp_matches_qual_chall_2026.csv':('ATP','challenger'),
 'atp_matches_futures_2025.csv':('ATP','itf'),'atp_matches_futures_2026.csv':('ATP','itf'),'wta_matches_2025.csv':('WTA','tour'),'wta_matches_2026.csv':('WTA','tour'),
 'wta_matches_qual_itf_2025.csv':('WTA','itf'),'wta_matches_qual_itf_2026.csv':('WTA','itf')}
for f,(c,l) in files.items():
    for r in csv.DictReader(open('/tmp/claude-0/tenis/'+f)):
        r['_c']=c; r['_l']=l; rows.append(r)
def sets(s):
    if not s or any(k in s for k in ['RET','W/O','DEF','ABD']): return None
    out=[]
    for x in s.split():
        p=x.split('(')[0].split('-')
        if len(p)!=2 or not p[0].isdigit() or not p[1].isdigit(): return None
        out.append((int(p[0]),int(p[1])))
    return out
rows=[r for r in rows if r['tourney_date']>='20250602']
rows.sort(key=lambda r:(r['tourney_date'],r['match_num'] or '0'))
TRAIN_END='20251201'
# perfiles de saque con partidos de entrenamiento (antes de TRAIN_END), actualizados walk-forward
sv=collections.defaultdict(lambda:[0,0]) # games, held
res=collections.defaultdict(list)
def add_counts(r):
    for side,o in (('w_','winner_id'),('l_','loser_id')):
        try:
            g=int(r[side+'SvGms']); bf=int(r[side+'bpFaced']); bs=int(r[side+'bpSaved'])
        except: continue
        k=r['_c']+r[o]; sv[k][0]+=g; sv[k][1]+=g-(bf-bs)
def hold(k):
    g,h=sv[k]; return h/g if g>=40 else None
for r in rows:
    s=sets(r['score'])
    if r['tourney_date']>=TRAIN_END and s and (r['best_of'] or '3')=='3':
        wr=int(r['winner_rank']) if r['winner_rank'] else None; lr=int(r['loser_rank']) if r['loser_rank'] else None
        fav_is_w = (wr is not None and lr is not None and wr<lr)
        rank_ok = wr is not None and lr is not None
        set1_w = s[0][0]>s[0][1]  # ganador del partido gano el set1
        n=len(s); games=sum(a+b for a,b in s); tb=any((a,b) in ((7,6),(6,7)) for a,b in s)
        hw=hold(r['_c']+r['winner_id']); hl=hold(r['_c']+r['loser_id'])
        res['all'].append(dict(lvl=r['_l'],c=r['_c'],set1_w=set1_w,n=n,games=games,tb=tb,fav_is_w=fav_is_w,rank_ok=rank_ok,
            gap=(abs(wr-lr) if rank_ok else None), favrank=(min(wr,lr) if rank_ok else None), hw=hw,hl=hl,
            fav_won_set=(rank_ok and (fav_is_w or (n==3))) ))
    add_counts(r)
A=res['all']; print('partidos test:',len(A))
def pc(xs,f): xs=list(xs); return (round(100*sum(1 for x in xs if f(x))/len(xs),1), len(xs)) if xs else None
print('1) Ganador 1er set gana partido:', pc(A,lambda x:x['set1_w']))
for l in ['tour','challenger','itf']: print('   ',l, pc([x for x in A if x['lvl']==l],lambda x:x['set1_w']))
R=[x for x in A if x['rank_ok']]
# favorito gana set1 -> gana partido
favset1=[x for x in R if (x['fav_is_w'] and x['set1_w']) or (not x['fav_is_w'] and not x['set1_w'])]
print('2) Favorito (mejor ranking) gana 1er set -> gana partido:', pc(favset1,lambda x:x['fav_is_w']))
for lo,hi in ((1,50),(50,150),(150,400),(400,5000)):
    sub=[x for x in favset1 if lo<=x['gap']<hi]; print('    diferencia ranking',lo,hi, pc(sub,lambda x:x['fav_is_w']))
for l in ['tour','challenger','itf']: print('    nivel',l, pc([x for x in favset1 if x['lvl']==l],lambda x:x['fav_is_w']))
print('3) Favorito gana al menos 1 set:', pc(R,lambda x:x['fav_won_set']))
for lo in (100,300,600): print('    diferencia >=',lo, pc([x for x in R if x['gap']>=lo],lambda x:x['fav_won_set']))
H=[x for x in A if x['hw'] is not None and x['hl'] is not None]
print('4) Ambos sacan bien (hold>=85%): tie-break', pc([x for x in H if x['hw']>=.85 and x['hl']>=.85],lambda x:x['tb']), ' mas de 20.5 juegos', pc([x for x in H if x['hw']>=.85 and x['hl']>=.85],lambda x:x['games']>20.5))
print('   Ambos >=80%: mas de 20.5', pc([x for x in H if x['hw']>=.80 and x['hl']>=.80],lambda x:x['games']>20.5), 'mas de 18.5', pc([x for x in H if x['hw']>=.80 and x['hl']>=.80],lambda x:x['games']>18.5))
print('   Ambos <=65%: menos de 22.5', pc([x for x in H if x['hw']<=.65 and x['hl']<=.65],lambda x:x['games']<22.5), ' 3 sets', pc([x for x in H if x['hw']<=.65 and x['hl']<=.65],lambda x:x['n']==3))
print('   Todos: mas de 18.5 juegos', pc(A,lambda x:x['games']>18.5), ' mas de 16.5', pc(A,lambda x:x['games']>16.5))
print('--- mas ---')
favlost=[x for x in R if not ((x['fav_is_w'] and x['set1_w']) or (not x['fav_is_w'] and not x['set1_w']))]
print('5) Favorito PIERDE 1er set -> remonta y gana:', pc(favlost,lambda x:x['fav_is_w']))
for lo,hi in ((1,50),(50,150),(150,400),(400,5000)):
    print('    diferencia',lo,hi, pc([x for x in favlost if lo<=x['gap']<hi],lambda x:x['fav_is_w']))
print('6) Ganador del 1er set gana 2-0 (sin 3er set):', pc(A,lambda x:x['set1_w'] and x['n']==2))
print('7) Favorito con gap>=400 gana el partido (prepartido):', pc([x for x in R if x['gap']>=400],lambda x:x['fav_is_w']))
print('   gap 150-400:', pc([x for x in R if 150<=x['gap']<400],lambda x:x['fav_is_w']), ' gap<50:', pc([x for x in R if x['gap']<50],lambda x:x['fav_is_w']))
print('8) Top-100 vs rival >400 puestos peor, ITF/challenger, favorito gana 1er set -> gana:', pc([x for x in favset1 if x['favrank']<=100 and x['gap']>=400],lambda x:x['fav_is_w']))
print('9) Partido igualado (gap<30) va a 3 sets:', pc([x for x in R if x['gap']<30],lambda x:x['n']==3))
