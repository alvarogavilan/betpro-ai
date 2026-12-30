# Viento de primavera de la MLB en los campos que faltaban (30/12/2026, escrito ANTES de calcular ninguna ganancia)
**Regla congelada el 26/12** (`hockey_beisbol/PROTOCOLO.md`): componente del viento previsto ≤ −6 mph (en contra del bateador) → Menos del total. No se toca el umbral.
**Qué faltaba:** solo se probó en 17 campos, con la orientación deducida del propio viento. Los demás se quedaron fuera por no tenerla: sus partidos nunca se han mirado con esta regla.
**Orientación:** de OpenStreetMap (plano del campo; bisectriz desde el home). Comprobación sin dinero: la etiqueta oficial del viento («Out To CF»…) y la dirección medida deben dar la misma orientación con ≤ 30° de diferencia; el campo que no cumpla en ninguna de las dos formas se quita y se dice.
**Previsión de verdad de la víspera:** GFS 0,25° (NOAA, S3), pasada de las 12 UTC del día anterior, viento a 10 m, hora más cercana al inicio. Años con archivo: 2021-25. 2020, solo con ERA5 si está guardado, se da como información.
**Línea:** la última previa de ESPN ya guardada (Bet365 si está), cuota real; anulada si empata.
## Prueba 1, independiente: campos que no están en `orientaciones_primavera.json`
Confirma con ROI > 0, z ≥ 1,65 y n ≥ 40.
## Prueba 2, no independiente: todos los campos, con orientación de OSM y GFS de la víspera
ROI > 0, z ≥ 2,4, n ≥ 100; 2021-23 y 2024-25 en positivo; ROI > 0 con media carrera peor.
## Decisión
- Pasan las dos → se activa con 50 € para febrero de 2027 (permiso del usuario del 26/12).
- Prueba 1 con ROI > 0 sin llegar a z o n, y prueba 2 aprobada → sigue en papel hasta tener 40 casos nuevos.
- Prueba 1 con ROI ≤ 0 → sigue en papel y se dice que no se confirma.
Informativo: umbrales 4, 5, 8, 10; por estado (Florida y Arizona); por año; hacia fuera → Más.
## Anexo 1 (30/12, con las orientaciones hechas y antes de calcular dinero)
- La coordenada oficial del estadio cae en el home (el centro del campo queda a 59-65 m). La orientación sale de encajar un abanico de 90° en el plano, buscando a ±32° de la línea home-centro.
- Cumplen (≤ 30° entre plano y etiqueta) y son nuevos: Tempe Diablo, American Family Fields, Charlotte Sports Park, Ed Smith. **Son la prueba 1.**
- Salt River Fields (31° de diferencia) y LECOM Park (sin plano en OSM) quedan fuera de la prueba 1; se dan aparte, solo como información.
- Prueba 2: el plano si cumple; si no hay plano válido, la orientación deducida que ya usaba la regla. Fuera los techos cerrados y los estadios sin ninguna de las dos.
## Resultado de las pruebas 1 y 2 (30/12): NO se confirma
Prueba 1: −35,6 % (n 15; ni siquiera llega al mínimo de 40). Prueba 2: +8,9 % (n 158, z 1,18); 2024-25 −5,8 %. Con el tiempo guardado de Open-Meteo (casi real) la misma regla da +30 % en sus campos y con la víspera +13,5 %: gran parte del +33,8 % venía de usar un tiempo que nadie tenía al apostar.
## Anexo 2 (30/12, escrito antes de calcular): previsión de la misma mañana
GFS de las 06 UTC del mismo día (publicado hacia las 11 UTC; los partidos empiezan desde las 17 UTC). Mismos campos y umbral que la prueba 2. Es una pregunta nueva hecha después de ver lo anterior: **no activa nada**, solo decide qué previsión usa el papel de 2027.
Se pasa el papel a la previsión de la mañana si ROI > 0, z ≥ 2,4, n ≥ 100 y 2024-25 en positivo.
### Resultado del anexo 2: NO se cumple
Mañana del partido: +9,9 % (n 163, z 1,35), 2024-25 −0,0 %. Media carrera peor, +5,4 %.
(Al calcularlo se corrigió el día de los partidos nocturnos, que caen en el día siguiente UTC; la víspera pasa de +8,9 % a **+8,1 %**, n 159, z 1,08; 2024-25 −6,0 %. Mismo veredicto. `salida.txt` ya lleva la corrección.)
## Conclusión
- La regla sigue en **papel** en 2027 con el umbral congelado. La expectativa honesta baja de +33,8 % a un +8 % sin demostrar.
- El efecto físico sí existe y la línea no lo recoge entero: +0,07 ± 0,02 carreras por mph hacia fuera (z 3,3); pero no basta para ganar con seguridad a la cuota.
- Comprobado: NFL viento usa previsiones archivadas de 2 y 1 días antes, y MLB calor GFS real. No tienen este fallo.
