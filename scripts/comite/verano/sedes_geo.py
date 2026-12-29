"""Corre en Actions: candidatos de coordenadas de cada (ciudad, país) de sedes_lista.json (geocodificador de Open-Meteo). La elección y revisión se hacen aparte, a la vista."""
import json,gzip,os,time,urllib.request,urllib.parse,re
L=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'sedes_lista.json'))); O=[]
def get(u):
    for i in range(6):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'comite-investigacion/1.0'}),timeout=40).read())
        except Exception as e: time.sleep(4*(i+1))
for c,p in L:
    r=[]
    for q in dict.fromkeys([c,c.split(',')[0],re.split(r'[,(/]| - ',c)[0].strip()]):
        r=(get('https://geocoding-api.open-meteo.com/v1/search?'+urllib.parse.urlencode(dict(name=q,count=20,language='en'))) or {}).get('results') or []; time.sleep(.15)
        if r: break
    O.append(dict(c=c,p=p,r=[{k:x.get(k) for k in('name','latitude','longitude','elevation','country','country_code','admin1','admin2','population','feature_code')} for x in r]))
json.dump(O,gzip.open('verano__sedes.json.gz','wt')); print(len(O),sum(not o['r'] for o in O))
