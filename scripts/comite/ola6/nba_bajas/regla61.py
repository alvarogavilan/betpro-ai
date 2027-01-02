"""REGLA 61 (congelada el 2/01/2027, SIN calcular su ganancia): efecto en el total de quien falta.
x = suma en los dos equipos de min_esperados/48 × (valt del ausente − media de su equipo); ausentes: ≥8 partidos con el equipo, ≥20 min de media, falt ≤ 10.
x ≥ +4 (faltan jugadores que suben el total) → Menos; x ≤ −4 (faltan los que lo bajan: pívots defensivos) → Más. Línea de cierre, cuota guardada o 1,909.
Uso: python3 regla61.py            -> solo cuenta partidos
     python3 regla61.py EXAMEN 12  -> ENTRENO y ELEGIR;  EXAMEN 3 -> CIEGO (una vez, solo si pasa)"""
import sys; A=sys.argv[1:]; sys.argv=['x']; exec(open('control.py').read().split("for n,k in((")[0])
x=col(base&(m.am>=20)); u=np.where(x>=4,W['U'],np.where(x<=-4,W['O'],np.nan))
print('partidos por época',[int((np.abs(x)>=4)[epo==e].sum()) for e in(1,2,3)])
if A[:1]==['EXAMEN']:
    for e in A[1]: print(e,'n {} {:+.1f}% z{:+.2f}'.format(*res(u,epo==int(e))))
