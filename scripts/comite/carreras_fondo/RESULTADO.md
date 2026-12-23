# Carreras a fondo: precio previo, lay, colocado, directo e historial (22-23/12/2026)

**Veredicto: no hay un «viento NFL» en las carreras.** De 954 variantes, solo una idea supera el CIEGO y la corrección por variantes: un lay en
trotones australianos que rinde un 0,5 % de lo arriesgado (unos 0,22 € por cada 50 € en riesgo). Es real en los datos pero muy pequeña y exige un
programa que apueste segundos antes de la salida. **Queda en papel, no va a dinero.**

## Qué era nuevo
El estudio del 15/12 solo usó el BSP. Los mismos ficheros públicos de Betfair Data Scientists (Australia y Nueva Zelanda, ene-2020 → nov-2026: 347.138
carreras de galgos, 115.122 de trotones y 134.471 de caballos) traen además el precio previo medio, el mejor back/lay a la hora programada, el BSP y el volumen
de colocado y los extremos en directo. Todo eso no se había probado. Fases: ENTRENO < 17-06-2023, ELEGIR < 10-03-2025, CIEGO hasta nov-2026.
Comisión del 5 % (y prueba al 8 %), errores agrupados por carrera e **impacto de nuestra propia apuesta de 50 €** (85 AUD) en la bolsa del BSP.

| Familia | Variantes | Pasan al CIEGO | Aprueban | Lo que se ve |
|---|---|---|---|---|
| A. Acorta/alarga y dinero desproporcionado | 90 | 0 | 0 | Al BSP, los que acortan valen menos y los que alargan más (A/E 0,91-0,98 frente a 1,00-1,11), pero no paga la comisión |
| B. Entrar a la hora programada y cerrar al BSP | 18 | 0 | 0 | El movimiento del último minuto apenas se predice (correlación 0,08-0,16); el modelo casi nunca ve margen |
| C. Colocado frente a ganador (BSP de los dos) | 42 | 5 | 0 | El colocado de trotones y galgos tiene ruido, pero en bolsas muy pequeñas |
| D. Pocos corredores, retirados, favorito y 2.º favorito | 84 | 0 | 0 | Ninguna combinación positiva y estable; favorito con ≤5 corredores: back −2,2 % y lay −0,2 % a ciegas |
| E. Historial: ganó la última, favorito batido, «casi gana», descanso, distancia, cajón | 192 | 0 | 0 | Lay al que ganó la última: −1 a −4 %. No están sobrevalorados |
| F. Directo con órdenes en reposo (delanteros y rematadores) | 192 (+12 retiradas) | 3 | 0 | Back al BSP y lay a mitad de precio en directo: −9 a −11 %; en delanteros, −6 a −8 % |
| G. Primera/última carrera, noche, fin de semana | 108 | 0 | 0 | No hay efecto «última carrera» |
| H. Modelo conjunto (LightGBM sobre el BSP) | 24 | 2 | 0 | Apenas mejora al BSP: logloss 0,27247 frente a 0,27249 en caballos |
| I. BSP con precio límite frente al libro de la hora programada | 192 | 6 | 2 (la misma idea) | Ver abajo |
| **Total** | **954** | **16** | **2 (una idea)** | Por azar pasarían el CIEGO ≈ 0,8 de 16; con Benjamini-Hochberg al 10 % sobre 954 quedan 2 |

## Lo mejor (con el impacto de 50 €)
| Regla | ENTRENO | ELEGIR | CIEGO | Lectura |
|---|---|---|---|---|
| **Trotones, lay al BSP si acorta ≥20 % (cuota 20+ a la hora programada)** | +0,3 % (n 37.014, z 3,51) | +0,3 % (n 18.040, z 2,61) | **+0,5 % (n 16.410, z 4,02)** | Aprueba. ROI sobre lo arriesgado |
| **Ídem, acorta ≥35 %** | +0,5 % (n 19.678, z 4,63) | +0,4 % (n 9.107, z 2,23) | **+0,6 % (n 8.154, z 3,92)** | Aprueba (subconjunto de la anterior) |
| Galgos, back a colocado con BSP ≥20 % sobre lo justo (justo <2) | +4,2 % (n 2.993, z 1,98) | +4,2 % (n 4.821, z 2,39) | +6,5 % (n 2.437, z 1,96) | No supera la corrección. Solo caben ~17 AUD por apuesta |
| Trotones, lay a colocado con sobreprecio >35 % | +1,9 % (z 1,19) | +4,4 % (z 2,35) | +3,5 % (n 1.684, z 1,87) | No supera la corrección. Compara dos BSP simultáneos: no se puede ordenar así |
| Galgos, back a ganador si el colocado va corto >20 % | +5,8 % (z 1,59) | +4,2 % (z 1,17) | +12,5 % (n 6.722, z 2,83) | No supera la corrección, sin impacto y con el mismo problema de simultaneidad |
| Caballos rematadores, back en reposo en directo a 3×BSP (BSP 3-8) | +4,5 % (z 1,06) | +14,6 % (z 2,53) | +5,3 % (n 5.755, z 1,04) | Falla |
| Trotones, back en reposo a 5×BSP (BSP 8-20) | +15,5 % (z 5,89) | +8,6 % (z 2,42) | +3,9 % (n 49.839, z 1,10) | Falla y se va apagando |

**La regla de trotones.** El BSP exagera el acortamiento de los no favoritos en un mercado estrecho: ganan más de lo que decía el libro a la hora
programada (A/E 1,11-1,32), pero mucho menos de lo que dice el BSP (A/E 0,72-0,88). Es positiva los 7 años y con comisión del 8 % (CIEGO +0,4 % y +0,5 %).
- Tamaño: ~790 apuestas al mes. Arriesgando 50 € en cada una salieron en el CIEGO unos 170 € al mes al 5 % (unos 140 € al 8 %): 17 de 21 meses en positivo, el peor −193 €. Se gana ~1,2 € casi siempre y se pierden 50 € una de cada ~50 veces.
- El impacto es un modelo, no una prueba: el precio real de casar 50 € solo se sabe apostando o registrando en vivo.
- Mercado exacto: Betfair Exchange → carreras de trotones (Harness) de Australia → Ganador → lay «al BSP con cuota máxima». Bet365 no tiene equivalente.
  No se ha podido comprobar que betfair.es ofrezca estos mercados.

## Punto por punto
1. **Antelación en Reino Unido e Irlanda: sin medir.** `promo.betfair.com` (MORNINGWAP/PPWAP) dio 403 desde Actions el 15/12 y desde aquí el dominio está
   bloqueado; no se ha buscado copia. No se ha podido leer sus condiciones. En los datos australianos no hay precio de la mañana, solo la media previa de todo el día.
2. **Lay de perfiles «populares»:** no hay sobrevaloración que pague la comisión (familias D, E, G).
3. **Colocado, pocos corredores y retirados:** solo ruido en bolsas pequeñas. Los ficheros no dicen a qué hora se retira cada uno, así que el factor de reducción no se puede medir.
4. **Directo:** hay mínimos y máximos cruzados, no la serie segundo a segundo. Con órdenes fijas se pierde: solo casan cuando ya vas mal. La posición en carrera no viene.
5. **Estado de la pista:** ninguna de las fuentes abiertas usadas trae el estado con hora de publicación. Sin medir.

PMU no se ha repetido: paga por bolsa común, sin precio previo cogible, y con una retención del 16-28 %.

## Errores encontrados por el camino
- **Plazas de colocado observadas.** La primera pasada usaba cuántos se colocaron de verdad; con empate en meta, una carrera de 2 plazas parecía de 3 y la regla de galgos
  salía al +11,0 % (z 4,00) a ciegas. Con las plazas deducidas del precio previo baja a +6,5 % (z 1,96). Por esta corrección el CIEGO de las familias C e I de colocado se calculó dos veces.
- **BSP sin impacto.** Back a trotones de cuota 20+ que alargan ≥35 %: +24 % y +42 % al BSP publicado; con 50 € propios, −8 % y −16 %.
- **SELECTION_ID.** Cambia con el cajón: el historial de cada animal hay que seguirlo por nombre.
- **Stop en directo.** «Lay y back más barato en directo» no es una orden fija; se retiraron sus 12 variantes, que siguen contando.

## Reglas exactas para seguir en papel (nada de dinero)
**R1. Trotones Australia (Betfair, solo mercado de Ganador).** A la hora programada, precio medio = √(mejor back × mejor lay) de cada participante; probabilidad = 1/medio dividido
entre la suma de la carrera (todos con back y lay, suma entre 0,90 y 1,15). Si 1/probabilidad ≥ 20: lay al BSP con responsabilidad fija y cuota máxima = (1/probabilidad)/1,20.
Se liquida con el fichero mensual de Betfair. Pasar a dinero solo con ≥ 6 meses en vivo, comisión real y precio casado real, ROI > 0 y z > 1,65.

**R2. Galgos Australia, colocado.** Con esas probabilidades p, probabilidad de colocarse con el modelo de Henery (p^0,7 para el segundo y p^0,55 para el tercero).
Si lo justo es < 2: back a colocado al BSP con cuota mínima = 1,20 × lo justo. Apunta cuánto dinero casa: ahí está el límite.

**R3. Smarkets, caballos de Reino Unido e Irlanda (laboratorio en papel; no se ha tocado).** Fotos a −24 h, −6 h, −1 h y la última antes de la salida, mercado de ganador, ≥5 corredores:
- R3a: si entre −6 h y −1 h el precio medio sube ≥8 % y queda entre 3 y 8 → back a −1 h al mejor back. Contraste: si baja ≥8 % → lay a −1 h al mejor lay.
- R3b: si a −6 h la cuota es ≥20 y a −1 h ha bajado ≥20 % → lay a −1 h al mejor lay, responsabilidad 1.
- R3c (si hay mercado de colocado): Henery con p^0,7 y p^0,7; back a colocado a −1 h si la cuota ≥ 1,20 × lo justo y lo justo es < 2.
- Medir ROI con la comisión de Smarkets y movimiento hasta la última foto. Paso a examen con n ≥ 300 en R3a y R3c y n ≥ 3.000 en R3b (gana poco y a menudo).

Qué desbloquearía el punto 1: que el usuario baje con su propia cuenta los históricos gratuitos (nivel BASIC) de historicdata.betfair.com de Reino Unido e Irlanda.

Archivos: `PROTOCOLO.md` (escrito antes), `cargar.py`, `base.py`, `familias.py`, `modelo.py`, `auditoria.py`, `salida_*.txt`.

```json
[
 ["Carreras", "Trotones Australia: lay al BSP al no favorito (cuota 20+) que acorta ≥20 % en el último momento", "registra", "954 variantes; ciego n 16.410, z 4,02 con impacto de 50 €", "+0,5 % de lo arriesgado (~0,22 € por apuesta); solo Betfair y con programa. En papel"],
 ["Carreras", "Galgos Australia: back a colocado al BSP con cuota ≥20 % sobre lo justo", "vigila", "ciego n 2.437, z 1,96; no supera la corrección", "+6,5 %, pero solo caben unos 10 € por apuesta"],
 ["Carreras", "Caballos, trotones y galgos: seguir o ir contra el que acorta o alarga", "no", "90 variantes, 0 pasan", "Movimiento real pero menor que la comisión"],
 ["Carreras", "Lay a favoritos, ganadores de la última, favoritos batidos, «casi gana»", "no", "276 variantes, 0 pasan", "Ninguna ventaja estable"],
 ["Carreras", "Pocos corredores o muchos retirados: favorito y segundo favorito", "no", "84 variantes (ya incluidas en la fila anterior), 0 pasan", "Ninguna ventaja estable"],
 ["Carreras", "Directo: delanteros y rematadores con órdenes fijas", "no", "204 variantes, 0 aprueban", "Back y lay a mitad de precio: −9 a −11 %"],
 ["Carreras", "Precio de la mañana frente al BSP en Reino Unido e Irlanda", "sindatos", "La descarga oficial da 403", "Hace falta la cuenta del usuario o registro propio en Smarkets"],
 ["Carreras", "Estado de la pista con hora de publicación", "sindatos", "Sin fuente abierta", "Sin medir"]
]
```
