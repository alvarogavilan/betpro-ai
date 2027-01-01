import sys; sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/directo_sucesos'); from comun import *; from base import reg,est as est_,tx,fin,RES; import pandas as pd
from datetime import timedelta,timezone
AB='abrir' in sys.argv; K=Kalshi('dl/dsuc__kal_nhl_*.gz'); MES='JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split()
G={r['id']:r for r in lee('dl/dsuc__nhl_0.jsonl.gz') if r.get('x') and r['p']}; G=dict(sorted(G.items(),key=lambda x:x[1]['t']))
ALT={'TB':('TB','TBL'),'NJ':('NJ','NJD'),'SJ':('SJ','SJS'),'LA':('LA','LAK'),'UTAH':('UTA','UTAH'),'MTL':('MTL','MON'),'WSH':('WSH','WAS')}; a_=lambda x:ALT.get(x,(x,)); J={}; DIA={}
for i,r in G.items():
    et=datetime.fromtimestamp(ts(r['t']),timezone.utc)-timedelta(hours=5); DIA[i]=et.date(); f=f'{et:%y}{MES[et.month-1]}{et:%d}'
    for a in a_(r['eq']['away']['ab']):
        for h in a_(r['eq']['home']['ab']):
            if f+a+h in K.m: J[i]=f+a+h
gol=lambda r:int(r['eq']['home']['p'])+int(r['eq']['away']['p']); mal={i for i,j in J.items() if any(m[2]!=(gol(G[i])>m[0]) for m in K.m[j]['TOTAL'])}
for i in mal: J.pop(i)
c1,c2=cortes([G[i]['t'] for i in J]); fase=lambda t:1 if t<c1 else 2 if t<c2 else 3; print('partidos',len(J),'malos',len(mal),c1,c2)
jug={}
for i,r in G.items():
    for s in('home','away'): jug.setdefault((r['eq'][s]['ab'],DIA[i]),i)
A=defaultdict(list)
def ap(v,i,t,cl,si,eq=None):
    if i not in J or not t: return
    q=K.compra(J[i],cl,t,si,None if cl=='TOTAL' else (lambda m:m[1] in a_(eq)))
    if q: A[v].append((fase(G[i]['t']),str(DIA[i]),1/q[0]-1 if q[1] else -1.,i))
seg=lambda s:int(s.split(':')[0])*60+int(s.split(':')[1]); npp=0
for i,r in G.items():
    fp={x[1]:ts(x[0]) for x in r['p'] if x[5]=='Period End' and x[0]}; hm,aw=r['eq']['home'],r['eq']['away']
    mar={}
    for x in r['p']: mar[x[1]]=(x[3],x[4])
    for per in(1,2):
        pen=[(seg(x[1]),x[9] or 2,x[4]) for x in r['x'] if x[2]=='penalty' and x[0]==per and x[1] and (x[9] or 2) in(2,5,4)]; g=[(seg(x[1]),x[4]) for x in r['x'] if x[2]=='goal' and x[0]==per]; res={}
        for t,du,eq in pen:
            # coincidentes: mismo segundo, equipos distintos
            if any(t2==t and e2!=eq and d2==du for t2,d2,e2 in pen): continue
            if du==2 and any(t<=tg<=t+120 and ge!=eq for tg,ge in g): continue
            q=t+du*60-1200
            if q>0: res[eq]=max(res.get(eq,0),q)
        if len(res)==1:
            eq,q=next(iter(res.items()))
            if q>=60: npp+=1; rv=hm if eq==r['na'] else aw; ap('H1 superioridad ≥60 s tras el descanso → gana ese equipo',i,fp.get(per),'GAME',True,rv['ab']); ap('H2 superioridad ≥60 s → Más',i,fp.get(per),'TOTAL',True)
    ap('H3 1.er descanso → Más siempre',i,fp.get(1),'TOTAL',True); ap('H4 2.º descanso → Menos siempre',i,fp.get(2),'TOTAL',False)
    if 2 in mar and mar[2][0]==mar[2][1]:
        ay=DIA[i]-timedelta(1); ch,ca=(hm['ab'],ay) in jug,(aw['ab'],ay) in jug
        if ch!=ca: ap('H5 empate tras 2 periodos → contra el que jugó ayer',i,fp.get(2),'GAME',True,(aw if ch else hm)['ab'])
    if 4 in mar and 3 in fp: ap('H6 prórroga → local',i,fp[3],'GAME',True,hm['ab']); ap('H7 prórroga → visitante',i,fp[3],'GAME',True,aw['ab'])
print('superioridades que pasan',npp)
for v in sorted(A):
    x={}; 
    for q in A[v]: x.setdefault(q[3],q)
    x=list(x.values()); reg(v,[q[2] for q in x],[q[0] for q in x],[q[1] for q in x],abrir=AB)
fin()
