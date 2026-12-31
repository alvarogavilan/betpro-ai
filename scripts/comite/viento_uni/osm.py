"""Busca cada estadio por nombre en OpenStreetMap (≤ 15 km de su ciudad) y baja el polígono del campo. Solo descarga; corre en Actions. Uso: osm.py <estadios.json> <salida.json>"""
import json,re,sys,time,urllib.request,urllib.parse
E=json.load(open(sys.argv[1])); H=['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter']; T0=time.time()
def q(s):
    for i in range(5):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(H[i%2],data=urllib.parse.urlencode({'data':s}).encode(),headers={'User-Agent':'research-script'}),timeout=150).read())
        except Exception as e: print('fallo',i,repr(e)[:80],flush=True); time.sleep(15*(i+1))
    return {}
VA=set('stadium field park baseball complex the at of ballpark university and'.split()); pal=lambda s:set(re.findall(r'[a-z0-9]+',s.lower()))-VA
R={}; N=[]
for i in range(0,len(E),12):
    B=E[i:i+12]; s='[out:json][timeout:140];('+''.join(f'nwr["name"]["leisure"~"stadium|pitch|sports_centre|park"]["sport"~"baseball"](around:15000,{x[5]},{x[6]});nwr["name"~"Stadium|Field|Park|Ballpark"]["leisure"="stadium"](around:15000,{x[5]},{x[6]});' for x in B)+');out tags center;'
    N+=(q(s).get('elements') or []); print(i,len(N),round(time.time()-T0),'s',flush=True); time.sleep(3)
km=lambda a,b,c,d:(((a-c)*110.5)**2+((b-d)*88)**2)**.5; M={}
for x in E:
    c=[]
    for w in N:
        p=w.get('center') or w; t=w.get('tags') or {}
        if 'lat' not in p or km(x[5],x[6],p['lat'],p['lon'])>16: continue
        for n in{t.get('name',''),t.get('alt_name',''),t.get('official_name','')}:
            a,b=pal(x[2]),pal(n); k=len(a&b)
            if k and b: c.append((round(k/len(a|b)+.3*(b<=a or a<=b)+.15*('baseball' in t.get('sport','')),2),n,p['lat'],p['lon'],t.get('sport')))
    c.sort(key=lambda z:-z[0]); M[x[0]]=c[:3]
print('con nombre',sum(1 for v in M.values() if v and v[0][0]>=.5),'de',len(E),flush=True); P=[(k,v[0]) for k,v in M.items() if v and v[0][0]>=.5]; G=[]
for i in range(0,len(P),25):
    s='[out:json][timeout:140];('+''.join(f'way["leisure"="pitch"]["sport"~"baseball"](around:220,{v[2]},{v[3]});' for _,v in P[i:i+25])+');out tags geom;'; G+=[dict(id=w['id'],t=w.get('tags'),g=[[p['lat'],p['lon']] for p in w.get('geometry') or [] if p]) for w in q(s).get('elements') or []]; time.sleep(3)
json.dump(dict(m=M,campos=G),open(sys.argv[2],'w'),ensure_ascii=False); print('campos',len(G),round(time.time()-T0),'s')
