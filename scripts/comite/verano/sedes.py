"""Sitúa cada (ciudad, país) de ESPN con geonamescache (población ≥ 500) y escribe sedes_ok.json. Las dudosas y las que no salen se imprimen para corregirlas a mano en FIJAS.
Uso: python3 sedes.py <dir de geonamescache> <dir datos>"""
import sys,os,re,json,gzip,glob,unicodedata,collections; sys.path.insert(0,sys.argv[1]); import geonamescache
A=os.path.dirname(os.path.abspath(__file__)); GC=geonamescache.GeonamesCache(min_city_population=500); no=lambda s:re.sub(r'[^a-z0-9 ]','',unicodedata.normalize('NFD',s.replace('ø','o').replace('Ø','O').replace('æ','ae').replace('å','a').replace('ß','ss').lower().replace('-',' ')).encode('ascii','ignore').decode()).strip()
PA={'USA':'US','Brazil':'BR','Mexico':'MX','Argentina':'AR','Colombia':'CO','Japan':'JP','Peru':'PE','China PR':'CN','Norway':'NO','Denmark':'DK','Sweden':'SE','Austria':'AT','Switzerland':'CH','Ecuador':'EC','Paraguay':'PY','Bolivia':'BO','Uruguay':'UY','Republic of Ireland':'IE','Ireland':'IE','Canada':'CA','Chile':'CL','Venezuela':'VE','Costa Rica':'CR','Honduras':'HN','Panama':'PA','Guatemala':'GT'}
US={v['name'].lower():k for k,v in GC.get_us_states().items()}; US['washington dc']='DC'; US['d.c.']='DC'; US['washington d.c.']='DC'
CAN={'ontario':'08','quebec':'10','québec':'10','british columbia':'02','alberta':'01','manitoba':'03','nova scotia':'07'}
FIJAS=json.load(open(A+'/sedes_fijas.json')) if os.path.exists(A+'/sedes_fijas.json') else {}
IX=collections.defaultdict(list)
for c in GC.get_cities().values():
    for n in {no(c['name'])}|{no(x) for x in c['alternatenames'] if x}: IX[c['countrycode'],n].append(c)
C=collections.Counter(); V=collections.defaultdict(collections.Counter)
for f in glob.glob(sys.argv[2]+'/verano__fut_*.gz'):
    for l in gzip.open(f,'rt'):
        p=json.loads(l)
        if any(o['to'] and o['qo'] and o['qu'] for o in p['od']): a=(p['sede'] or {}).get('address') or {}; k=(a.get('city'),a.get('country')); C[k]+=1; V[k][((p['sede'] or {}).get('fullName'),p['l'],p['eq']['home']['nom'])]+=1
O={}; print('ciudades',len(C))
for (c,p),n in C.most_common():
    k=f'{c}|{p}'
    if k in FIJAS:
        if FIJAS[k]: O[k]=FIJAS[k]
        continue
    if not c or p not in PA: print('SIN PAÍS',k,n,V[c,p].most_common(2)); continue
    t=[x.strip() for x in c.split(',')]; r=IX.get((PA[p],no(t[0])),[])
    if not r and '(' in c: r=IX.get((PA[p],no(c.split('(')[0])),[])
    if p in('USA','Canada') and len(t)>1:
        e=US.get(t[-1].lower()) or (t[-1] if len(t[-1])==2 else None); 
        if p=='Canada': e=CAN.get(t[-1].lower())
        r=[x for x in r if x['admin1code']==e]
    if not r: print('NO SALE',k,n,V[c,p].most_common(2)); continue
    r=sorted({x['geonameid']:x for x in r}.values(),key=lambda x:-x['population']); b=r[0]; q=[x for x in r[1:] if abs(x['latitude']-b['latitude'])+abs(x['longitude']-b['longitude'])>.5 and x['population']>.05*b['population']]
    if q or (b['population']<20000 and len(r)>1): print('DUDOSA',k,n,[(x['name'],x['admin1code'],x['population'],round(x['latitude'],1),round(x['longitude'],1)) for x in [b]+q[:3]],V[c,p].most_common(1))
    O[k]=[b['latitude'],b['longitude']]
json.dump(O,open(A+'/sedes_ok.json','w'),ensure_ascii=False,indent=0); print('situadas',len(O),'partidos',sum(n for (c,p),n in C.items() if f'{c}|{p}' in O),'de',sum(C.values()))
# control: sedes muy pequeñas y equipos cuyas sedes de casa caen lejos entre sí
if '-v' in sys.argv:
    import math
    di=lambda a,b:111*math.hypot(a[0]-b[0],(a[1]-b[1])*math.cos(math.radians(a[0])))
    P=lambda k:min(GC.get_cities().values(),key=lambda c:di((c['latitude'],c['longitude']),O[k]))
    E=collections.defaultdict(collections.Counter)
    for (c,p),v in V.items():
        for (cam,l,t),n in v.items(): 
            if f'{c}|{p}' in O: E[l,t][f'{c}|{p}']+=n
    for (l,t),s in E.items():
        m=s.most_common(1)[0][0]; f=[(k,n,round(di(O[m],O[k]))) for k,n in s.items() if di(O[m],O[k])>150]
        if f: print('LEJOS',l,t,m,s[m],f)
    for k in []:
        if k not in FIJAS:
            c=P(k)
            if c['population']<9000: print('PEQUEÑA',k,c['name'],c['admin1code'],c['population'],[round(x,2) for x in O[k]],C[tuple(None if y=='None' else y for y in k.split('|'))],[x[0][2] for x in V[tuple(k.split('|'))].most_common(1)])
