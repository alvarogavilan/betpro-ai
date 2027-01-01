import json,collections,numpy as np,pandas as pd
D='/home/user/ag_datos/esoccer/'
jl=lambda f:[json.loads(l) for l in open(D+f)]
EV,RES=jl('eventos.jsonl'),jl('resultados.jsonl')
# El grabador guardaba el orden al revés cuando entraban varios resultados a la vez (arreglado el 1/01/2027): se invierte aquí
_g=collections.defaultdict(list)
for r in RES: _g[(r['k'],r['fecha_ultimo'],r['visto'])].append(r)
for v in _g.values():
    if len(v)>1 and v[0]['visto']<1798830000:
        for r in v: r['orden']=len(v)-1-r['orden']
cl=lambda e:'|'.join([e['src']]+sorted([e['h'].lower(),e['a'].lower()]))
pp=collections.defaultdict(list)
for e in EV: pp[cl(e)].append(e)
for v in pp.values(): v.sort(key=lambda e:e['t'])
rp=collections.defaultdict(list)
for r in RES: rp[r['k']].append(r)
mal=0
for k,rs in rp.items():
    for r in rs:
        if r['orden']==0:
            c=[e for e in pp.get(k,[]) if abs(e['t']-r['fecha_ultimo'])<=180 and 'R' not in e]
            if c: c[0]['R'],c[0]['RH']=r['ft'],r['ht']
# goles por jugador: la siguiente foto de la pareja trae la serie ya con este partido
for v in pp.values():
    for i,e in enumerate(v):
        if 'R' not in e: continue
        for g in v[i+1:i+4]:
            if g['foto']>e['t']+900 and g.get('f') and g.get('th') and len(g['th'])==len(g['f'])==len(g['ta']):
                f=g['f']; 
                if f[-1]==e['R'] and (g['hz'] or [None])[-1]==e['RH'] and g['th'][-1]+g['ta'][-1]==e['R']:
                    x,y=g['th'][-1],g['ta'][-1]; e['GH'],e['GA']=(x,y) if g['h'].lower()==e['h'].lower() else (y,x)
                break
F=[]
for e in EV:
    if 'R' not in e: continue
    ft=(e['ft'] or [[None]*3])[0]; ht=(e['ht'] or [[None]*3])[0]
    F.append(dict(id=e['id'],src=e['src'],comp=e['comp'],h=e['h'].lower(),a=e['a'].lower(),t=e['t'],foto=e['foto'],dur=e['dur'],L=ft[0],o=ft[1],u=ft[2],LH=ht[0],oh=ht[1],uh=ht[2],R=e['R'],RH=e['RH'],GH=e.get('GH'),GA=e.get('GA'),n=e['n'],f=e['f'],hz=e['hz'],cd=e['cd'],nft=len(e['ft'] or []),nht=len(e['ht'] or [])))
d=pd.DataFrame(F).sort_values('t').reset_index(drop=True); d['dia']=pd.to_datetime(d.t,unit='s').dt.date.astype(str); d.to_pickle(D+'d.pkl')
if __name__=='__main__':
    print(len(EV),'eventos;',len(d),'con resultado;',d.GH.notna().sum(),'con goles por jugador;',d.LH.notna().sum(),'con 1.ª parte')
    print('margen partido',(1/d.o+1/d.u-1).describe()[['mean','50%']].round(3).to_dict(),'1.ª',(1/d.oh+1/d.uh-1).mean().round(3))
    print((d.t-d.foto).describe().round(0).to_dict()); print(d.groupby('dur').size().to_dict(), d.groupby('L').size().to_dict()); print('varias líneas',(d.nft>1).mean(),(d.nht>1).mean())
