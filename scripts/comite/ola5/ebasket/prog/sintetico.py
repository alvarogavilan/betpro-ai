# mercado justo inventado: el programa no debe encontrar nada (ROI ≈ −horquilla −comisión)
import pickle,json,gzip,numpy as np,datetime
D='/home/user/ag_datos/ola5/ebasket/'; L=pickle.load(open(D+'res_KXEBASKETBALLGAME.pkl','rb')); g=np.random.default_rng(1)
m,h,v=[gzip.open(D+f'sint/{x}_KXEBASKETBALLGAME.jsonl.gz','wt') for x in('mercados','hitos','velas')]
iso=lambda t:datetime.datetime.fromtimestamp(t,datetime.timezone.utc).isoformat()
from math import erf
for r in L:
    r['t']+=12*86400
    mu=g.normal(0,5); w=np.cumsum(np.r_[mu,g.normal(0,1.7,50)]); w[-1]+=.01; ga=int(w[-1]>0); N=[('a',1),('b',-1)]
    ev='KXEBASKETBALLGAME-'+datetime.datetime.fromtimestamp(r['t'],datetime.timezone(datetime.timedelta(hours=-5))).strftime('%y%b%d%H%M').upper()+r['a'][:4].upper()+r['b'][:4].upper()
    for s,k in N:
        nm=f"{r['e'+s]} ({r[s]})"; t=ev+'-'+s
        m.write(json.dumps(dict(ticker=t,event_ticker=ev,title='x',yes_sub_title=nm,close_time=iso(r['t']+53*60),result='yes' if (ga==1)==(k==1) else 'no',volume_fp='10'))+'\n'); V=[]
        for j in range(-40,51):
            x=w[max(j,0)]; sd=1.7*np.sqrt(50-max(j,0)+1e-3); p=.5+.5*erf(k*x/sd/2**.5); p=min(max(p,.02),.98); V.append([r['t']+60*j,round(p-.015,3),round(p+.015,3),0,0,p,1])
        v.write(json.dumps([t,V])+'\n')
    h.write(json.dumps(dict(ev=ev,tit=f"{r['ea']} ({r['a']}) vs {r['eb']} ({r['b']})",ini=iso(r['t']),vivo=None))+'\n')
[x.close() for x in(m,h,v)]
