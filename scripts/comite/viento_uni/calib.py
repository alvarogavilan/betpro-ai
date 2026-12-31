import json,numpy as np
from concurrent.futures import ProcessPoolExecutor
from orien import *
O=json.load(open('/home/user/ag_datos/prim/osm.json')); V=json.load(open('/home/user/betpro-ai/radar-betfair/src/beisbol-mlb-vuelo.json')); S=json.load(open('/home/user/betpro-ai/scripts/comite/primavera_campos/sedes.json')); OR=json.load(open('/home/user/betpro-ai/scripts/comite/primavera_campos/orientaciones.json'))
ver={v[0]:(v[1],v[2],v[3]) for v in V.values() if v[3] is not None}
for k,v in OR.items():
    if v['etiqueta'] is not None and v['deducida'] is not None and dif(v['etiqueta'],v['deducida'])<=15: ver[v['nombre']]=(S[k]['lat'],S[k]['lon'],v['deducida'])
km=lambda a,b,c,d:(((a-c)*110.5)**2+((b-d)*96)**2)**.5
L=[]
for n,(la,lo,az) in ver.items():
    for w in O.values():
        t=w['t'] or {}
        if t.get('leisure')=='pitch' and len(w['g'])>3 and km(la,lo,*np.mean(w['g'],axis=0))<.12: L.append((n,la,lo,az,w['g']))
if __name__=='__main__':
    with ProcessPoolExecutor() as ex: R=list(ex.map(eje,[x[4] for x in L]))
    ok=0;m=0
    for (n,la,lo,az,g),e in zip(L,R):
        if e:
            h=np.degrees(np.arctan2((e[6]-lo)*np.cos(np.radians(la)),e[5]-la))%360; m+=1; ok+=dif(e[0],az)<=20; print(f'{n[:32]:32s} real {az:5.0f} plano {e[0]:4d} iou {e[1]} margen {e[2]} segunda {e[3]} area {e[4]} {"OK" if dif(e[0],az)<=20 else "MAL"} | home→centro del plano {h:.0f}')
    print('sedes con verdad',len(ver),'planos',m,'bien',ok)
