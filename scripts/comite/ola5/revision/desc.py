import json,sys,statistics as S
sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/ncaab_descanso'); import descanso as DE
F={}
for l in open('arb/descanso.jsonl'):
    x=json.loads(l); F.setdefault(x['id'],{})[x['foto']]=x
d=[];cam=[];val=0
for i,f in F.items():
    a=f.get(1); b=f.get(2)
    if not a: continue
    k=DE.justa(a.get('kalshi') or []); v=(a['vivo'] or {}).get('total'); v2=(b or {}).get('vivo',{}).get('total') if b else None
    if k and v: d.append((v-k,a['nombre'],v,round(k,1),v2,a.get('p'),a.get('trio')))
    if v and v2: cam.append(v2-v)
print(len(F),'con k y v',len(d)); x=[r[0] for r in d]; q=sorted(x)
print('media',S.mean(x),'mediana',S.median(x),'p5,25,75,95',[round(q[int(len(q)*p)],1) for p in(.05,.25,.75,.95)],'|>=3|',sum(abs(z)>=3 for z in x)/len(x))
print('cambio foto1->2',len(cam),S.mean(cam),sum(abs(z)>=3 for z in cam))
kk=[(r[4]-r[2],r[3]-r[2]) for r in d if r[4]]
g=[a for a,b in kk if b>=2];print('k>v+2: cambio de ESPN 5 min despues',len(g),S.mean(g) if g else '')
g=[a for a,b in kk if b<=-2];print('k<v-2:',len(g),S.mean(g) if g else '')
for r in sorted(d)[:6]+sorted(d)[-4:]: print(r)
# señal con linea ESPN vs Kalshi
for i,f in F.items():
    a=f.get(1)
    if not a or (a.get('trio') or -9)<DE.ALTO: continue
    k=DE.justa(a.get('kalshi') or []); pk=None
    if k:
        z=DE.rasgos(a['box'],a['ph'],a['pa'],a['pre'].get('total'),a['pre'].get('sp'),k-a['ph']-a['pa']); pk=DE.prevision(z)[0] if z else None
    print(a['nombre'][:50],'trio',round(a['trio'],2),'espn',(a['vivo']or{}).get('total'),'p',a.get('p'),'| kalshi',k and round(k,1),'p',pk,'foto2',(f.get(2)or{}).get('vivo',{}).get('total'),'cumple',a['cumple'])
