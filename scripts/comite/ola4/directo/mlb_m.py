import sys,re; sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/directo_sucesos'); from comun import *; from base import reg,est as est_,tx,fin,RES; import pandas as pd
from datetime import timedelta,timezone
AB='abrir' in sys.argv; K=Kalshi('dl/dsuc__kal_mlb_*.gz'); MES='JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(); G={}
for r in lee('dl/dsuc__mlb_[0-9].jsonl.gz'):
    if r['est'] in('Final','Completed Early','Game Over') and len(r['p'])>40: G[r['id']]=r
G=dict(sorted(G.items(),key=lambda x:x[1]['t'])); pk=defaultdict(list)
for j in K.m:
    m=re.match(r'(\d\d[A-Z]{3}\d\d)(\d{4})?([A-Z]+?)(G?\d)?$',j); pk[(m[1],m[3])].append((j,m[2]))
ALT={'AZ':('AZ','ARI'),'ATH':('ATH','OAK'),'CWS':('CWS','CHW'),'WSH':('WSH','WAS'),'TB':('TB','TBR'),'KC':('KC','KCR'),'SD':('SD','SDP'),'SF':('SF','SFG')}; J={}; DIA={}
for i,r in G.items():
    et=datetime.fromtimestamp(ts(r['t']),timezone.utc)-timedelta(hours=4); DIA[i]=et.date(); f=f'{et:%y}{MES[et.month-1]}{et:%d}'; c=[]
    for a in ALT.get(r['a'],(r['a'],)):
        for h in ALT.get(r['h'],(r['h'],)): c+=pk.get((f,a+h),[])
    if len(c)>1: c=[x for x in c if x[1] and abs(int(x[1][:2])*60+int(x[1][2:])-et.hour*60-et.minute)<=45]
    if len(c)==1: J[i]=c[0][0]
mal={i for i,j in J.items() if any(m[2]!=(sum(G[i]['fin'])>m[0]) for m in K.m[j]['TOTAL'])}
for i in mal: J.pop(i)
c1,c2=cortes([G[i]['t'] for i in J if K.m[J[i]]['TOTAL']]); fase=lambda t:1 if t<c1 else 2 if t<c2 else 3; print('partidos',len(G),'casados',len(J),'malos',len(mal),c1,c2)
A=defaultdict(list)
def ap(v,i,t,cl,si,eq=None):
    if i not in J or not t: return
    q=K.compra(J[i],cl,t,si,None if cl=='TOTAL' else (lambda m:m[1] in ALT.get(eq,(eq,))))
    if q: A[v].append((fase(G[i]['t']),str(DIA[i]),1/q[0]-1 if q[1] else -1.,i))
USO=defaultdict(lambda:defaultdict(int)); S={}
for i,r in G.items():
    st={}; vis={}; lanz=defaultdict(int); fin_={}; mar={}; fuera={}
    for p in r['p']:
        eq='h' if p[1] else 'a'                       # lanza el local en la parte alta
        st.setdefault(eq,p[2]); lanz[(eq,p[2])]+=sum(e[0]=='P' for e in p[10]); 
        if p[2]==st[eq]: vis[(eq,p[0])]=1
        fin_[(p[0],p[1])]=ts(p[8]); mar[(p[0],p[1])]=(p[5],p[6])
    d=DIA[i]; c={e:sum(USO[r[e]][d-timedelta(k)] for k in(1,2,3)) for e in'ha'}
    enter={}
    for e,top in(('h',1),('a',0)):
        q=[p for p in r['p'] if p[1]==top and p[0]<=5]; enter[e]=(all(p[2]==st.get(e) for p in q),len(q))
    S[i]=dict(c=c,fin=fin_,mar=mar,ent=enter)
    for (e,x),n in lanz.items():
        if x!=st[e]: USO[r[e]][d]+=n
ok=[i for i in G if i in J and (DIA[i].month,DIA[i].day)>=(4,1) and S[i]['fin'].get((5,0))]
base=[sum(S[i]['c'].values()) for i in ok if fase(G[i]['t'])==1]; bd=[abs(S[i]['c']['h']-S[i]['c']['a']) for i in ok if fase(G[i]['t'])==1]; hi,lo,dh=np.percentile(base,80),np.percentile(base,20),np.percentile(bd,80); print('refresco 3 días (suma): p20 %d p80 %d, diferencia p80 %d'%(lo,hi,dh))
for i in ok:
    s=S[i]; x=sum(s['c'].values()); t=s['fin'][(5,0)]; r=G[i]
    if x>=hi: ap('M1 refrescos cansados tras la 5.ª → Más',i,t,'TOTAL',True)
    if x<=lo: ap('M1 refrescos frescos tras la 5.ª → Menos',i,t,'TOTAL',False)
    z=s['c']['h']-s['c']['a']
    if abs(z)>=dh: ap('M1 contra el equipo con el refresco cansado',i,t,'GAME',True,r['a'] if z>0 else r['h'])
    e=s['ent']
    if all(e[k][0] and e[k][1]>=21 for k in'ha'): ap('M4 los dos abridores, ≥21 bateadores → Más',i,t,'TOTAL',True)
for i,s in S.items():
    r=G[i]; m,f=s['mar'],s['fin']
    if (10,1) in f and (9,0) in f:
        t=f[(9,0)]; ap('M2 entradas extra → Más',i,t,'TOTAL',True); ap('M2 entradas extra → Menos',i,t,'TOTAL',False); ap('M2 entradas extra → local',i,t,'GAME',True,r['h']); ap('M2 entradas extra → visitante',i,t,'GAME',True,r['a'])
    for n,u,si in((7,8,True),(8,8,True),(6,6,False)):
        if (n,0) in m and abs(m[(n,0)][0]-m[(n,0)][1])>=u: ap(f'M3 diferencia ≥{u} tras {n} → {"Más" if si else "Menos"}',i,f[(n,0)],'TOTAL',si)
for v in sorted(A):
    x={}
    for q in A[v]: x.setdefault(q[3],q)
    x=list(x.values()); reg(v,[q[2] for q in x],[q[0] for q in x],[q[1] for q in x],abrir=AB)
fin()
