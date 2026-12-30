"""Campos de béisbol de OpenStreetMap (leisure=pitch + sport=baseball/softball) a ≤ 600 m de cada estadio de estadios.json. Corre en Actions."""
import json,os,sys,time,urllib.request,urllib.parse
A=os.path.dirname(os.path.abspath(__file__)); E=json.load(open(sys.argv[1] if len(sys.argv)>1 else A+"/estadios.json")); L=sorted({(round(v['lat'],5),round(v['lon'],5)) for v in E.values()}); os.makedirs('salida',exist_ok=True); R={}
H=['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter']
def q(s):
    for i in range(6):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(H[i%2],data=urllib.parse.urlencode({'data':s}).encode(),headers={'User-Agent':'research-script'}),timeout=200).read())
        except Exception as e: print('fallo',i,e,flush=True); time.sleep(20*(i+1))
for i in range(0,len(L),25):
    B=L[i:i+25]; s='[out:json][timeout:170];('+''.join(f'way["leisure"="pitch"]["sport"~"baseball|softball"](around:600,{a},{b});way["leisure"="stadium"]["sport"~"baseball|softball"](around:600,{a},{b});' for a,b in B)+');out tags geom;'
    for w in (q(s) or {}).get('elements') or []: R[w['id']]=dict(t=w.get('tags'),g=[[p['lat'],p['lon']] for p in w.get('geometry') or [] if p])
    print(i,len(R),flush=True); json.dump(R,open(sys.argv[2] if len(sys.argv)>2 else 'salida/beisuni2__osm.json','w')); time.sleep(4)
