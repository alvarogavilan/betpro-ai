"""Campos de béisbol y estadios de OpenStreetMap alrededor (~12 km) de la ciudad de cada equipo. Solo descarga; corre en Actions. Uso: osm.py <estadios.json> <salida.json>"""
import json,sys,time,urllib.request,urllib.parse
E=json.load(open(sys.argv[1])); H=['https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter']; T0=time.time(); R=dict(campos=[],estadios=[],hechos=[]); via=0
def q(s):
    global via
    for i in range(4):
        try: r=json.loads(urllib.request.urlopen(urllib.request.Request(H[via],data=urllib.parse.urlencode({'data':s}).encode(),headers={'User-Agent':'research-script'}),timeout=100).read()); return r if 'elements' in r else None
        except Exception as e: print('fallo',i,H[via][8:25],repr(e)[:80],flush=True); time.sleep(12*(i+1)); via=1-via
for i in range(0,len(E),5):
    if time.time()-T0>1500: break
    B=E[i:i+5]; b=[f'({x[5]-.11:.3f},{x[6]-.13:.3f},{x[5]+.11:.3f},{x[6]+.13:.3f})' for x in B]
    r=q('[out:json][timeout:90];('+''.join(f'way["leisure"="pitch"]["sport"="baseball"]{c};' for c in b)+');out tags geom;('+''.join(f'nwr["leisure"="stadium"]{c};' for c in b)+');out tags center;')
    if r:
        for w in r['elements']:
            t=w.get('tags') or {}
            if w.get('geometry'): R['campos'].append(dict(id=w['id'],t=t,g=[[p['lat'],p['lon']] for p in w['geometry'] if p]))
            else: p=w.get('center') or w; R['estadios'].append(dict(id=w['id'],n=[t[k] for k in('name','alt_name','official_name','old_name') if t.get(k)],s=t.get('sport'),p=[p.get('lat'),p.get('lon')]))
        R['hechos']+=[x[0] for x in B]
    json.dump(R,open(sys.argv[2],'w'),ensure_ascii=False); print(i,len(R['campos']),len(R['estadios']),round(time.time()-T0),'s',flush=True); time.sleep(2)
print('equipos hechos',len(R['hechos']),'de',len(E))
