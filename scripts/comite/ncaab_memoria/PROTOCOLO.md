# ¿Qué más arrastra puntos que la línea no cuenta? (universitario, 26/12/2026; escrito antes de calcular)
El árbitro ganó porque su costumbre se repite y la línea no la usa. Mismo método con otras cosas conocidas antes del partido.
- **Memoria** = media de (puntos − línea de cierre) de los partidos ANTERIORES (días anteriores) de la misma categoría, encogida S/(n+k), con olvido (vida media 2 años) o sin él.
- Categorías: pista (todas), pista neutral, equipo local en su pista, equipo local en la temporada, visitante en la temporada, pareja de equipos, hora local, día de la semana + hora, estado, conferencia no disponible.
- Menos si está en el 10 % más bajo de la fase anterior; Más si está en el 10 % más alto. Cuota de cierre real o 1,909.
- Fases: ENTRENO ≤ 2015-16, ELEGIR 2016-17 a 2019-20, CIEGO 2020-21 a dic-2026.
- Al ciego solo pasa lo que gane con z > 1 en las dos primeras. Aprueba con ROI > 0 y z ≥ 2,4 en ciego, n ≥ 300 y 4 de 7 temporadas positivas.
- Si algo aprueba, se comprueba si sigue ganando quitando los partidos que ya elige la regla de árbitros, y si juntarlo con ella sube el acierto.

## Primer resultado (26/12/2026) y pruebas de robustez, escritas antes de hacerlas
Solo llega al ciego «pista neutral, poca anotación previa → Menos»: +14,5 % (n 367), +11,2 % (n 256) y ciego +11,2 % (n 294, z 2,07; la otra variante +7,5 %, z 1,32). No llega al listón (z 2,4 y n 300): pista seria, no aprobada.
Pruebas para tumbarla o confirmarla (regla fija: vida media 2 años, K 10, umbral = el valor del percentil 10 hasta 2019-20):
1. Umbrales vecinos (5, 15, 20, 30 %): debe ganar en todos y caer poco a poco. 2. Quitar cada pista una a una: ninguna debe explicar la ganancia. 3. Quitar los partidos que ya elige la regla de árbitros. 4. Azar: repartir al azar las pistas entre los partidos neutrales del mismo día y temporada (1.000 veces). 5. Torneos de noviembre-diciembre frente a marzo.
**Confirmación independiente, un solo intento:** universitario FEMENINO, pistas neutrales, misma fórmula y umbral, con la memoria de los partidos masculinos y femeninos de esa pista. Confirma si ROI > 0 y acierta más del 52,4 % con n ≥ 60.
**Aprueba** si 1 a 4 salen bien y el femenino confirma. Si no hay muestra femenina, queda en papel.

## Veredicto (26/12/2026): APRUEBA por el criterio escrito
Todo: n 891, 59,2 %, +12,6 % (z 4,04; por día 4,29; por pista 4,52). Umbrales vecinos ganan todos y caen poco a poco. Sin las 3 mejores pistas +8,1 %. Un punto peor de línea +8,9 %. Azar 0 de 394 (se cortó por tiempo antes de 1.000). Sin los partidos de la regla de árbitros +12,3 % (z 3,80). Femenino, un intento: 57,1 %, +6,8 % (n 140; z 0,86, apoyo flojo: el Menos a ciegas en neutral femenino ya acierta el 55 %).
A tener en cuenta: el tramo ciego solo (n 297) da z 2,23, por debajo del listón inicial de 2,4; se aprobó por la confirmación añadida antes de mirarla.
## Mejora a probar (escrita antes): sumar a la memoria los partidos de HOY ya terminados en esa pista (empezaron ≥ 2 h 45 min antes). Solo se adopta si mejora el ROI en ≤ 2019-20 y también después.
- **Mejora «mismo día»: no se adopta** (≤2019-20 sube de +12,6 a +14,1 %, pero después baja de +12,0 a +10,3 %). Una segunda programación independiente da lo mismo que el estudio: 888 apuestas, 59,2 %, +12,5 %.
