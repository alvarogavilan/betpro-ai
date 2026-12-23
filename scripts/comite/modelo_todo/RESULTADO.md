# Modelo único de todos los deportes (23/12/2026)
**No aprueba.** 137.609 partidos, 5,98 millones de apuestas posibles a precio de compra real, todos los deportes a la vez.

| Perfil (umbral fijado en ELEGIR) | CIEGO | Acierto | ROI | z |
|---|---|---|---|---|
| Todo, valor ≥ 4 % | 691 | 52,9 % | +0,5 % | 0,13 |
| Pocos fallos (precio ≥ 0,70), valor ≥ 2 % | 1.792 | 79,9 % | +1,0 % | 0,84 |

Pagando 2 céntimos más: −3,6 % y −1,5 %. El modelo predice mejor que el precio en las cuatro fases, pero la mejora solo cubre el coste.

**Repetición en 6 épocas** (cada una con un modelo entrenado sin ella, no cronológico): favoritos con valor ≥ 0 → 50.478 apuestas, 81 % de acierto, necesitan 83 %, −1,6 % (z −7,4).

**Pistas que han caído**
- Esports, favoritos con valor ≥ 2 %: +12,6 % en ELEGIR y +13,7 % en CIEGO (n 69 y 98), pero +0,1 % en las 6 épocas (n 669).
- «El mercado exagera tras un desplome en directo»: pierde o queda a cero en los deportes con muestra (fútbol −3,4 %, tenis −2,9 %, esports 0,0 %, NHL −1,7 %).

**Pista viva: NHL con el modelo, valor ≥ 0.** n 168, acierta 77 % y necesita 68 %, +15,8 % (z 2,98); al peor precio de los 2 min siguientes, +13,6 %. Casi todo en directo. Unas 45 al mes en temporada.
Reservas: es el mejor de 11 deportes (por azar pasa el 3,6 % de las veces, sin contar los umbrales y perfiles mirados); con valor ≥ −1 % ya pierde (−0,9 %, n 1.615); no se sabe qué cuota daría Betfair o Bet365.

**Examen:** modelo congelado (`modelo_congelado.*`), `examen.py`, partidos de NHL posteriores al entrenamiento. Aprueba con n ≥ 100, ROI > 0 y z > 1,65, y ROI > 0 al peor precio. 15/03/2027.
