import sys; sys.path.insert(0,"/tmp/claude-0/s/121186258727/scratchpad/aud_py")
import json,numpy as np,matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
O=json.load(open('/home/user/ag_datos/prim/osm.json')); S=json.load(open('/home/user/betpro-ai/scripts/comite/primavera_campos/sedes.json')); M=json.load(open('/home/user/betpro-ai/radar-betfair/src/beisbol-primavera.json'))['campos']
fig,ax=plt.subplots(4,6,figsize=(24,17)); ax=ax.ravel()
import collections; print(collections.Counter((w['t'] or {}).get('leisure') for w in O.values()))
for a,(k,c) in zip(ax,M.items()):
    la,lo=c[1],c[2]; n=0
    for w in O.values():
        if not w.get('g'): continue
        p=np.array([((q[1]-lo)*111320*np.cos(np.radians(la)),(q[0]-la)*110540) for q in w['g']])
        if np.hypot(*p.mean(0))>230: continue
        t=w['t'] or {}; n+=1; s=t.get('leisure') or t.get('building') or ''; a.plot(*p.T,lw=2 if s=='pitch' else .8,color='green' if s=='pitch' else 'gray'); 
    z=np.radians(c[3]); a.arrow(0,0,100*np.sin(z),100*np.cos(z),color='red',width=2); a.set_title(f"{k} {c[0][:22]} {c[3]}° ({n})",fontsize=10); a.set_xlim(-200,200); a.set_ylim(-200,200); a.set_aspect('equal')
plt.tight_layout(); plt.savefig('planos.png',dpi=60)
