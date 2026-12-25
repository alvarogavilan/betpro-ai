"""Sustituto+: ¿cuánto cambia el resultado a cuota real si la apuesta pasa al suplente? Ver PROTOCOLO.md.
Uso: python3 -W ignore estudio.py <espn_dk.jsonl.gz> <sustituto.jsonl.gz>"""
import sys,gzip,json,re,numpy as np,pandas as pd
from collections import defaultdict
MK={'Shots on Target Milestones':('tiros a puerta',1),'Shots Milestones':('remates',0),'Fouls Committed Milestones':('faltas cometidas',2),'Fouls Milestones':('faltas recibidas',3),'Anytime Goalscorer':('goleador',4),'To Receive a Card':('tarjeta',6)}
M={}
for l in gzip.open(sys.argv[2],'rt'):
    d=json.loads(l); J={x[0]:x for x in d['j']}; cam={}
    for m,te,ps,tx in d['c']:
        n=re.findall(r'\d+',str(m)); mi=min(95,int(n[0])) if n else 70
        if len(ps)>=2:
            a,b=ps[0],ps[1]
            if J.get(a,[0]*9)[4]==1 and J.get(b,[1]*9)[4]==0: a,b=b,a       # a entra, b sale
            if a in J and b in J: cam[b]=(a,mi)
    M[d['ev']]=(d['f'][:16],J,cam)
print('partidos con alineación',len(M),'· con cambios emparejados',sum(bool(v[2]) for v in M.values()),'· cambios por partido',round(np.mean([len(v[2]) for v in M.values() if v[2]]),1))
# historia: parte del partido que juega el suplente (solo partidos anteriores)
H=defaultdict(list); prev={}; pos=defaultdict(list)
for ev,(f,J,cam) in sorted(M.items(),key=lambda x:x[1][0]):
    if not cam: continue
    for i,x in J.items():
        if x[4]!=1: continue
        P=(x[5] or '?')[:2]; h=H[i][-12:]; b=np.mean(pos[P][-3000:]) if len(pos[P])>100 else .12; prev[ev,i]=(sum(h)+b*4)/(len(h)+4),len(H[i])
    for i,x in J.items():
        if x[4]==1: r=(95-cam[i][1])/95 if i in cam else 0.; H[i].append(r); pos[(x[5] or '?')[:2]].append(r)
R=[]; v=lambda x,c:(x[8+c] or 0)
for l in gzip.open(sys.argv[1],'rt'):
    d=json.loads(l); m=M.get(d['ev'])
    if not m or not m[2]: continue
    f,J,cam=m; st=any(x[8] for x in J.values())
    for p in d.get('ps') or []:
        if p['k'] not in MK: continue
        nom,c=MK[p['k']]; x=J.get(p.get('a')); o=(p.get('current') or {}).get('over'); t=(p.get('current') or {}).get('target') or 1
        if not x or x[4]!=1 or not o or o<=1 or (c<4 and not st): continue
        s=J.get(cam[x[0]][0]) if x[0] in cam else None; q=v(x,c)+(v(x,7) if c==6 else 0); qs=(v(s,c)+(v(s,7) if c==6 else 0)) if s else 0
        pr=prev.get((d['ev'],x[0]),(np.nan,0)); R.append((d['ev'],d['l'],f,x[0],x[5],nom,float(t),float(o),q>=t,q>=t or qs>=t,q+qs>=t,s is not None,pr[0],pr[1]))
R=pd.DataFrame(R,columns='ev l f a pos mk t o solo A B sus resto nh'.split()).drop_duplicates(['ev','a','mk','t']); R['per']=np.where(R.f<'2026-10-01','E',np.where(R.f<'2026-11-15','L','C')); R.to_pickle(sys.argv[2]+'.pkl')
def z(d,c):
    g=pd.DataFrame(dict(e=d.ev,x=np.where(d[c],d.o,0)-1)).groupby('e').x.agg(['sum','size']); r=g['sum'].sum()/g['size'].sum(); e=g['sum']-r*g['size']; return 100*r,r*g['size'].sum()/((e**2).sum()**.5+1e-9)
print('\nA cuota DraftKings, titulares. normal → con Sustituto+ (A)')
for (mk,t),d in R.groupby(['mk','t']):
    if len(d)<800: continue
    print(f'{mk} {t:.0f}+ (n {len(d)}, cuota media {d.o.median():.2f}): acierta {d.solo.mean():.3f} → {d.A.mean():.3f} (subida {100*(d.A.mean()/d.solo.mean()-1):.0f}%) · rinde {z(d,"solo")[0]:+.1f}% → {z(d,"A")[0]:+.1f}% · sumando los dos {z(d,"B")[0]:+.1f}%')
print('\nPor cuota y por minutos que suele dejar (resto previsto), liquidación A: ENTRENO | ELEGIR | CIEGO')
for (mk,t),d in R.groupby(['mk','t']):
    if len(d)<800: continue
    for lo,hi in((1.01,1.6),(1.6,2.2),(2.2,3.5),(3.5,8)):
        for r0,r1 in((0,.12),(.12,.2),(.2,1)):
            q=d[(d.o>=lo)&(d.o<hi)&(d.resto>=r0)&(d.resto<r1)]
            if len(q)<250: continue
            f=[]
            for p in 'ELC': w=q[q.per==p]; f.append(f'{z(w,"A")[0]:+.1f}% (n {len(w)}, z {z(w,"A")[1]:.1f})' if len(w)>30 else '-')
            print(f'  {mk} {t:.0f}+ cuota {lo}-{hi} resto {r0:.0%}-{r1:.0%}: normal {z(q,"solo")[0]:+.1f}% →',' | '.join(f))
