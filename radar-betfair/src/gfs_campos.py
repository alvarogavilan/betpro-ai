"""GFS (pasada de las 12 UTC de la VÍSPERA) en cada campo de béisbol, hora a hora: el mismo dato, sacado igual, que los exámenes de scripts/comite/temperatura_rara.
Universitario: temperatura °C y, en los campos con orientación (beisbol-uni-viento.json, junto al de la MLB), viento hacia fuera en mph y temperatura °C (uniT). MLB: temperatura °F y viento hacia fuera en mph. Días: el de hoy y, si ya ha salido su pasada, el de mañana.
Uso: gfs_campos.py <beisbol-uni-normales.json> <beisbol-mlb-vuelo.json> <salida.json> [día AAAA-MM-DD, el de juego en EE. UU.]"""
import os,sys,json,time,math,urllib.request,datetime as dt,eccodes as ec
from concurrent.futures import ThreadPoolExecutor
C=[(c[0],c[1]) for c in json.load(open(sys.argv[1]))['campos']]; M={k:v for k,v in json.load(open(sys.argv[2])).items()}; UV=json.load(open(os.path.join(os.path.dirname(os.path.abspath(sys.argv[2])),'beisbol-uni-viento.json'))); PR=json.load(open(os.path.join(os.path.dirname(os.path.abspath(sys.argv[2])),'beisbol-primavera.json')))['campos']; MP=json.load(open(os.path.join(os.path.dirname(os.path.abspath(sys.argv[2])),'beisbol-mlb-propio.json')))['campos']
D1=dt.timedelta(days=1); hoy=(dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)-dt.timedelta(hours=8)).replace(hour=0,minute=0,second=0,microsecond=0)
DIAS=[dt.datetime.fromisoformat(sys.argv[4])] if len(sys.argv)>4 else [hoy,hoy+D1]
def leer(u,g=None):
    for j in range(3):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':g} if g else {}),timeout=30).read()
        except Exception as e: er=e; time.sleep(1+j)
    raise er
def punto(z,la,lo):
    y,x=(90-la)*4,(lo%360)*4; m,n=int(y),int(x); p,s=y-m,x-n; return float(z[m,n]*(1-p)*(1-s)+z[m+1,n]*p*(1-s)+z[m,(n+1)%1440]*(1-p)*s+z[m+1,(n+1)%1440]*p*s)
def una(a):
    run,f=a; u=f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{run:%Y%m%d}/12/atmos/gfs.t12z.pgrb2.0p25.f{f:03d}'; L=[l.split(':') for l in leer(u+'.idx').decode().splitlines()]; Z=[]
    for v,n in(('TMP','2 m above ground'),('UGRD','10 m above ground'),('VGRD','10 m above ground')):
        i=next(i for i,l in enumerate(L) if l[3]==v and l[4]==n); g=ec.codes_new_from_message(leer(u,f'bytes={L[i][1]}-{int(L[i+1][1])-1}')); Z.append(ec.codes_get_values(g).reshape(721,1440)); ec.codes_release(g)
    m={}
    for k,(_,la,lo,az,_n) in M.items(): t,x,y=(punto(z,la,lo) for z in Z); r=math.radians(az); m[k]=[round((t-273.15)*1.8+32,1),round((x*math.sin(r)+y*math.cos(r))*2.23694,2)]
    fuera=lambda la,lo,az:round((punto(Z[1],la,lo)*math.sin(math.radians(az))+punto(Z[2],la,lo)*math.cos(math.radians(az)))*2.23694,2); w={k:fuera(*v[1:4]) for k,v in UV.items()}; tu={k:round(punto(Z[0],v[1],v[2])-273.15,2) for k,v in UV.items()}
    p={k:[round(punto(Z[0],v[1],v[2])-273.15,2),fuera(*v[1:4])] for k,v in PR.items()}   # pretemporada de la MLB
    mp={k:[round((punto(Z[0],c['lat'],c['lon'])-273.15)*1.8+32,2)]+[round(punto(z,c['lat'],c['lon'])*2.23694,3) for z in Z[1:]] for k,c in MP.items()}   # campo propio: °F y las dos componentes del viento en mph
    return (run+dt.timedelta(hours=f)).strftime('%Y-%m-%dT%H'),[round(punto(Z[0],la,lo)-273.15,2) for la,lo in C],m,w,tu,p,mp
O={'pasadas':[],'horas':{},'mlb':{},'uni':{},'uniT':{},'prim':{},'propio':{}}
for i,d in enumerate(DIAS):
    run=d-dt.timedelta(hours=12)
    if i:   # la de mañana solo si ya está entera
        try: urllib.request.urlopen(urllib.request.Request(f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{run:%Y%m%d}/12/atmos/gfs.t12z.pgrb2.0p25.f046.idx',method='HEAD'),timeout=20)
        except Exception: print('la pasada de mañana aún no está'); continue
    with ThreadPoolExecutor(8) as e:
        for h,o,m,w,tu,p,mp in e.map(una,[(run,f) for f in range(24,46)]): O['horas'][h]=o; O['mlb'][h]=m; O['uni'][h]=w; O['uniT'][h]=tu; O['prim'][h]=p; O['propio'][h]=mp   # de 12 UTC del día de juego a 9 UTC del siguiente
    O['pasadas'].append(run.strftime('%Y-%m-%dT%H'))
json.dump(O,open(sys.argv[3],'w'),separators=(',',':')); print('GFS',O['pasadas'],len(O['horas']),'horas',len(C),'campos universitarios',len(M),'MLB',len(UV),'universitarios con viento')
