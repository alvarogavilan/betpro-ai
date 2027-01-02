"""Diagnóstico de A1≥2 a la línea de salida (ya abierta)."""
import sys; sys.argv=['x']; exec(open('estudio.py').read().split("if __name__")[0])
l,f,k=V['UNI TOTAL A1≥2 APERTURA']; u=f(); ve=[M.epo==e for e in(1,2,3)]; L=lambda nm,u,kk=True:print(f'{nm:44s}',' | '.join(F(M.res(u,kk&e)) for e in ve),'| todo',F(M.res(u,kk)))
L('salida',u); L('salida, medio punto peor',f(.5)); L('salida, un punto peor',f(1.)); x=M.t('A1'); c=M.uT(x>=2,x<=-2); L('mismos partidos, al cierre',c,np.isfinite(u)); L('solo Menos',u,x>0); L('solo Más',u,x<0)
for z in(3,2,1): L(f'nivel {z}',u,M.niv==z)
print(' '.join('%d:%d/%+.0f%%'%(y%100,*M.res(u,M.X.temp.values==y)[:2]) for y in range(2007,2027)))
L('R61≥3 todas las épocas',M.uT(M.t('R61')>=3,M.t('R61')<=-3))
