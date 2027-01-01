"""Tabla para la app: al descanso, Battle de 8 min, solo 2026. Probabilidad real y cuota mínima con un 10 % de colchón, por goles esperados (≈ línea del partido)."""
import json
src=open('descanso.py').read().split("print('\\nMÁS goles")[0]; exec(src)
g=2*L.sum(1); w=ok&(y==2026); O=[]; q=np.where(fav,S[:,0],S[:,1]); u=np.where(fav,S[:,1],S[:,0])
M={'empate':(H[:,0]==H[:,1],F[:,0]==F[:,1]),'ambos2':(np.ones(len(m),bool),(S>0).all(1)),'pierde':(H[:,0]!=H[:,1],np.where(H[:,0]<H[:,1],S[:,0],S[:,1])>0)}
for n,(lo,hi) in {'4,5':(4,5),'5,5':(5,6),'6,5':(6,7),'7,5':(7,8.5)}.items():
    f=[n]
    for k,(c,e) in M.items():
        z=w&c&(g>=lo)&(g<hi); p=e[z].mean(); f+=[int(z.sum()),round(100*p),round(1.10/(p-1.64*(p*(1-p)/z.sum())**.5)+.005,2)]
    O.append(f); print(f)
json.dump(O,open('tabla.json','w'))
