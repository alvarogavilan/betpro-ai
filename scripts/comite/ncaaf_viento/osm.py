"""Estadios y rectángulos de juego de OpenStreetMap alrededor (~12 km) de la ciudad de cada sede. Solo descarga; corre en Actions. Uso: osm.py <sedes.json> <salida.json>"""
import json,sys,time,urllib.request,urllib.parse
E=json.load(open(sys.argv[1])); H=['https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter']; T0=time.time(); R=dict(campos=[],estadios=[],hechos=[]); via=0
def q(s):
    global via
    for i in range(4):
        try: r=json.loads(urllib.request.urlopen(urllib.request.Request(H[via],data=urllib.parse.urlencode({'data':s}).encode(),headers={'User-Agent':'research-script'}),timeout=100).read()); return r if 'elements' in r else None
        except Exception as e: print('fallo',i,H[via][8:25],repr(e)[:80],flush=True); time.sleep(12*(i+1)); via=1-via
for i in range(0,len(E),4):
    if time.time()-T0>2100: break
    B=E[i:i+4]; b=[f'({x[3]-.11:.3f},{x[4]-.14:.3f},{x[3]+.11:.3f},{x[4]+.14:.3f})' for x in B]
    r=q('[out:json][timeout:90];('+''.join(f'nwr["leisure"="stadium"]["name"]{c};' for c in b)+')->.s;(way["leisure"="pitch"](around.s:70);'+''.join(f'way["leisure"="pitch"]["sport"~"american_football"]{c};' for c in b)+');out tags geom;.s out tags center;')
    if r:
        for w in r['elements']:
            t=w.get('tags') or {}
            if w.get('geometry'):
                if len(w['geometry'])<200: R['campos'].append(dict(id=w['id'],s=t.get('sport'),n=t.get('name'),g=[[p['lat'],p['lon']] for p in w['geometry'] if p]))
            else: p=w.get('center') or w; R['estadios'].append(dict(id=w['id'],n=[t[k] for k in('name','alt_name','official_name','old_name','short_name') if t.get(k)],s=t.get('sport'),p=[p.get('lat'),p.get('lon')]))
        R['hechos']+=[x[0] for x in B]
    json.dump(R,open(sys.argv[2],'w'),ensure_ascii=False); print(i,len(R['campos']),len(R['estadios']),round(time.time()-T0),'s',flush=True); time.sleep(2)
print('sedes hechas',len(R['hechos']),'de',len(E))
