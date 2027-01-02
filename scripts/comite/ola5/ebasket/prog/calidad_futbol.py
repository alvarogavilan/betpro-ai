# calidad del fútbol esport: hora, escala, marcador. No calcula ganancias. Marcadores solo hasta el 11/12 salvo la coherencia.
import json,gzip,re,collections,datetime,zoneinfo,numpy as np
NY=zoneinfo.ZoneInfo('America/New_York'); K='/home/user/ag_datos/ola5/ebasket/kal/'; S='KXESOCCERGAME'; ME={m:i+1 for i,m in enumerate('JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split())}
lee=lambda f:(json.loads(l) for l in gzip.open(K+f+'_'+S+'.jsonl.gz','rt'))
def iso(s):
    try: return datetime.datetime.fromisoformat(s.replace('Z','+00:00')).timestamp()
    except Exception: return None
M=collections.defaultdict(dict); cl={}
for m in lee('mercados'): M[m['event_ticker']][m['yes_sub_title']]=m['result']; cl[m['event_ticker']]=iso(m['close_time'] or '')
G=collections.defaultdict(list); ok=collections.Counter(); na=0; liga=collections.Counter(); ej=[]
for h in lee('hitos'):
    e=h['ev']; m=re.match(S+r'-(\d\d)([A-Z]{3})(\d\d)(\d\d)(\d\d)',e)
    if not m or e not in M: na+=1; continue
    t=datetime.datetime(2000+int(m[1]),ME[m[2]],int(m[3]),int(m[4]),int(m[5]),tzinfo=NY).timestamp(); ini=iso(h['ini'] or ''); fin=iso(h['fin'] or '') or cl[e]; r=M[e]; v=h.get('vivo') or {}; d=h.get('det') or {}
    val=list(r.values()).count('yes')==1; liga[re.sub(r'(20\d\d)?( Week)? ?#?\d+|January|December|November|October|20\d\d','',d.get('tournament_name') or '-').strip()]+=1
    G[datetime.datetime.fromtimestamp(t,NY).strftime('%m-%d')].append((ini!=t,(fin-ini)/60,(cl[e]-ini)/60,val))
    if val and v.get('home_score') is not None:
        hs,as_=v['home_score'],v['away_score']; g='Tie' if hs==as_ else d.get('home_team_name') if hs>as_ else d.get('away_team_name'); ok[('marcador=resultado',r.get(g)=='yes')]+=1; P=v.get('home_periods') or {}; ok['partes',len(P)]+=1; ok['suma',sum(P.values())==hs]+=1
        if r.get(g)!='yes' and len(ej)<4: ej.append((e,hs,as_,g,r))
print('sin cruzar',na,'eventos',len(M),ok); print(ej); print(liga.most_common(8))
for k in sorted(G,key=lambda k:(k<'06',k)):
    R=G[k]; print(k,len(R),'val %.2f'%np.mean([x[3] for x in R]),'ini≠prog %.2f'%np.mean([x[0] for x in R]),'fin-ini',np.percentile([x[1] for x in R],(1,5,50,95,99)).round(0),'cierre-ini',np.percentile([x[2] for x in R],(5,50,95)).round(0))
