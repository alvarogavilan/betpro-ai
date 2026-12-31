"""Qué falta en cada campo. Mismo emparejamiento por nombre que examen.py, sin leer resultados. Uso: estado.py <osm.json> <salida.json>"""
import sys,json,re,numpy as np
from concurrent.futures import ProcessPoolExecutor
sys.path.insert(0,'../viento_uni'); from orien import eje
O=json.load(open(sys.argv[1])); E=json.load(open('../viento_uni/estadios.json')); A1=json.load(open('../viento_uni/az1.json'))
km=lambda a,b,c,d:(((a-c)*110.5)**2+((b-d)*88)**2)**.5; VA=set('stadium field park baseball complex the at of ballpark university and'.split()); pal=lambda s:set(re.findall(r'[a-z0-9]+',s.lower()))-VA
vis=set(); W=[]
for w in O['campos']:
    if w['id'] not in vis and len(w['g'])>3: vis.add(w['id']); W.append((*np.mean(w['g'],axis=0),w))
CA={}
for x in E:
    a=pal(x[2]); pt=lambda n:(lambda b:len(a&b)/len(a|b)+.3*(b<=a or a<=b) if a&b else 0)(pal(n)); c=[]
    st=[(z['p'],max([pt(n) for n in z['n']]+[0]),z['n']) for z in O['estadios'] if z['p'][0] and km(x[5],x[6],*z['p'])<17]; st=[q for q in st if q[1]>=.5]
    for la,lo,w in W:
        if km(x[5],x[6],la,lo)<17:
            v=pt(w['t'].get('name',''))
            if v>=.5: c.append((-v,0,w['id'],w['g']))
            c+=[(-q[1],km(*q[0],la,lo),w['id'],w['g']) for q in st if km(*q[0],la,lo)<.2]
    CA[x[0]]=(sorted(c,key=lambda z:(z[0],z[1])),st)
G={c[2]:c[3] for v,_ in CA.values() for c in v}
if __name__=='__main__':
    with ProcessPoolExecutor(2) as ex: EJ=dict(zip(G,ex.map(eje,G.values())))
    S={}
    for x in E:
        c,st=CA[x[0]]; v=[q for q in c if EJ[q[2]]]; e=EJ[v[0][2]] if v else None; ok=bool(e and e[1]>=.92 and e[2]>=.03) or x[0] in A1
        S[x[0]]=dict(ok=ok,az=A1.get(x[0],e[0] if e else None),e=e,way=v[0][2] if v else None,g=v[0][3] if v else None,sin_area=len(c),st=st)
        if not ok: print(x[0],x[2][:34],'|',x[3],x[4],'| part',x[7],'|',('iou %.3f mar %.3f az %d/%d d %.2f'%(e[1],e[2],e[0],e[3],v[0][1])) if e else f'SIN PLANO (cand {len(c)}, estadios {len(st)}, cerca <3km {sum(km(x[5],x[6],l,o)<3 for l,o,_ in W)})')
    print('fiables',sum(s['ok'] for s in S.values())); json.dump(S,open(sys.argv[2],'w'))
