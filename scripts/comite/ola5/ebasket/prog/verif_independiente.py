import gzip,json,numpy as np,collections,datetime as dt
K='/home/user/ag_datos/ola5/ebasket/kal/'; L=lambda f:[json.loads(x) for x in gzip.open(K+f+'_KXEBASKETBALLGAME.jsonl.gz','rt')]
M=collections.defaultdict(list)
for m in L('mercados'): M[m['event_ticker']].append(m)
V={t:v for t,v in L('velas')}; R=collections.defaultdict(list); mal=0
def px(x,hist): return None if x is None else (x*100 if hist else x)
for h in L('hitos'):
    v=h.get('vivo') or {}; a,b=v.get('away_periods') or {},v.get('home_periods') or {}
    if 'period_4' not in a or 'period_4' not in b: continue
    d=b['period_1']-a['period_1']
    if abs(d)<9: continue
    l='home' if d>0 else 'away'; n=(h['det'] or {}).get(l+'_team_name'); ms=[m for m in M[h['ev']] if m['yes_sub_title']==n]
    if len(ms)!=1: mal+=1; continue
    m=ms[0]; i=dt.datetime.fromisoformat(h['ini'].replace('Z','+00:00')).timestamp(); c=[x for x in V.get(m['ticker'],[]) if x[0]==i+8*60]
    if not c: continue
    x=c[0]; hist=m['_h']; bid,ask=px(x[1],hist),px(x[2],hist)
    if not ask or not bid or not x[6] or ask-bid>.08 or not .03<ask<.97: continue
    g=m['result']=='yes'; cost=ask+.07*ask*(1-ask); R[h['ini'][:7]].append(((1 if g else 0)/cost-1,g,ask))
for k,x in sorted(R.items()): print(k,len(x),'acierto',round(np.mean([y[1] for y in x]),3),'precio',round(np.mean([y[2] for y in x]),3),'ROI',round(100*np.mean([y[0] for y in x]),1))
T=[y[0] for x in R.values() for y in x]; print('total',len(T),round(100*np.mean(T),1),'z',round(np.mean(T)/np.std(T)*len(T)**.5,2),'sin casar',mal)
