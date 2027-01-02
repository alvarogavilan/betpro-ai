# mercado justo inventado, con los nombres y horas reales de Kalshi pero resultados y precios INVENTADOS (goles Poisson, precio = probabilidad exacta ± 1,5 cént.)
import pickle,json,gzip,numpy as np,datetime,sys,os
from scipy.stats import poisson
D='/home/user/ag_datos/ola5/ebasket/'; L=pickle.load(open(D+'res_KXESOCCERGAME.pkl','rb')); g=np.random.default_rng(3); trampa='TRAMPA' in sys.argv
os.makedirs(D+'sint',exist_ok=True); m,h,v=[gzip.open(D+f'sint/{x}_KXESOCCERGAME.jsonl.gz','wt',compresslevel=1) for x in('mercados','hitos','velas')]
iso=lambda t:datetime.datetime.fromtimestamp(t,datetime.timezone.utc).isoformat(); K=np.arange(0,16); n=len(L); L=L+[(x[0]+66*86400,)+x[1:] for x in L[:10000]]; memo={}
def p3(la,lb,d):
    k=(round(la,2),round(lb,2),d)
    if k not in memo:
        M=np.outer(poisson.pmf(K,la),poisson.pmf(K,lb)); I=K[:,None]-K[None,:]+d; q=np.array([M[I>0].sum(),M[I==0].sum(),M[I<0].sum()]); memo[k]=q/q.sum()
    return memo[k]
for i,x in enumerate(L):
    t=x[0]; la,lb=g.choice([1.4,1.8,2.3,2.8],2); ga=g.poisson(la/10,10); gb=g.poisson(lb/10,10); A,B=np.r_[0,np.cumsum(ga)],np.r_[0,np.cumsum(gb)]; y=0 if A[-1]>B[-1] else 1 if A[-1]==B[-1] else 2
    o=datetime.datetime.fromtimestamp(t,datetime.timezone(datetime.timedelta(hours=-5 if t>1793512800 else -4))); ev=f"KXESOCCERGAME-{o.strftime('%y%b%d%H%M').upper()}{x[1][:4].upper()}{x[2][:4].upper()}"+('' if i<n else 'B'); nm=[f'{x[3]} ({x[1]})','Tie',f'{x[4]} ({x[2]})']
    PP=[p3(la*(10-max(j-1,0))/10,lb*(10-max(j-1,0))/10,int(A[max(j-1,0)]-B[max(j-1,0)])) if j<11 else None for j in range(-12,11)]
    for k in range(3):
        m.write(json.dumps(dict(ticker=f'{ev}-{k}',event_ticker=ev,yes_sub_title=nm[k],result='yes' if y==k else 'no',close_time=iso(t+750)))+'\n'); V=[]
        for j,p in zip(range(-12,11),PP):
            q=p[k]; q=q*.7 if trampa and k==1 and j<0 else q
            a,b=min(round(q+.015,2),.99),max(round(q-.015,2),.01); V.append([t+60*j,b,max(a,b+.01),0,0,q,float(g.random()<.8)])
        v.write(json.dumps([f'{ev}-{k}',V])+'\n')
    h.write(json.dumps(dict(ev=ev,tit=f'{nm[0]} vs {nm[2]}',vivo=dict(home_periods=dict(period_1=int(A[5]),period_2=int(A[-1]-A[5])),away_periods=dict(period_1=int(B[5]),period_2=int(B[-1]-B[5])),home_score=int(A[-1]),away_score=int(B[-1]))))+'\n')
[z.close() for z in(m,h,v)]
