# Béisbol universitario 2 (29/12/2026; escrito antes de mirar resultados)
**Errores de datos hallados (contando, sin resultados; salvo b).** (a) En 2026 ESPN no da sede en el 90 % de los partidos y se situó cada uno por el nombre del equipo («Auburn» → Nueva York, «Texas» → Alabama). Solo 388 de 1.383 tienen el tiempo del sitio bueno, y solo **10 de los 85** partidos fríos del ciego anterior. (b) El ganador de ESPN viene con local y visitante cambiados (el 99,8 % concuerda con el hándicap al corregirlo). `base.py` arregla los dos.
**Fases**: ENTRENO 2023-24, ELEGIR 2025, CIEGO 2026 (abril-junio). Pasa al ciego lo que tenga z > 1 en las dos primeras. Aprueba con ROI > 0, z ≥ 2, n ≥ 100 en ciego y las pruebas de robustez.
**Aviso**: «Menos» a todo ganó ~5 % en 2023-25 y 0,6 % en 2026: las reglas de Menos tienen que ganar también a esa base (se da la diferencia). Precio: cuota real de casa. Lo que dependa del tiempo tiene poca muestra ciega (388 partidos); lo de febrero y marzo no tiene ciego.
**Variantes** (cada una con una dirección; las marcadas ± en Más y en Menos):
- Aire: densidad ≥ p90 Menos, ≤ p10 Más (percentiles del entreno); humedad ≥ 85 % Menos, ≤ 35 % Más; altitud ≥ 1.000 m ±; lluvia prevista ≥ 0,2 mm/h Menos.
- Frío (≤ 10 °C) Menos con: noche (≥ 18 h local); viento en contra ≥ 5 mph (50°); línea ≥ 13; favorito local ≥ 65 %. Ganador con frío: local, visitante, favorito, no favorito. Equipo del norte (≥ 39°) visitante en el sur (≤ 35,5°) antes del 15/3: Menos, visitante, local.
- Calendario ±: viernes, sábado, domingo, martes-miércoles; 3.er partido de la serie; 18/5-31/5 (torneos y primeras regionales); junio; Omaha (≥ 12/6); primeras 3 semanas (≤ 5/3); noche; día. (Dobles jornadas: 12 partidos, no se prueba.)
- Línea ±: ≥ 14,5; ≤ 10,5; |favorito| ≥ 85 %; parejo (45-55 %). Casas distintas (≥ 1 carrera): Menos en la más alta, Más en la más baja, a 1,87.
- Movimiento apertura→cierre ≥ 1 al cierre: sube → seguir / ir en contra; baja → seguir / ir en contra.
- Ayer (media del total de los dos equipos) ≥ 18 ±, ≤ 7 ±.
- Ganador: local, visitante; favorito local, favorito visitante, no favorito local, no favorito visitante; cuota ≥ 3,5; favorito ≤ 1,25; no favorito local en domingo; favorito en viernes.
**Pendiente de descarga** (el PR #2048, solo workflow manual, no está fusionado): viento con la orientación real de cada campo (OpenStreetMap), sede buena de 2026, sófbol. Sus reglas quedan congeladas aquí: componente real ≥ 8 mph hacia dentro → Menos (vecinos 6 y 10), ≥ 10 hacia fuera → Más; sófbol: ≤ 10 °C → Menos, sin tocar.

## Congelado antes del ciego
Pasan 5 de 68: densidad ≥ p90, frío con línea ≥ 13, martes-miércoles, ≤ 5 marzo (sin ciego posible) y noche (≥ 18 h local), todas a Menos. Se abre 2026 una sola vez.

## Resultado del ciego (29/12/2026): no aprueba ninguna
Noche +1,1 % (n 469, z 0,26); martes-miércoles +2,3 % (n 258, z 0,40); densidad +0,2 % (n 13); frío con línea ≥ 13, n 2; ≤ 5 marzo, sin ciego.
**La regla vigente (≤ 10 °C → Menos) se queda sin confirmación en 2026**: con el sitio bueno solo hay 10 partidos (4 aciertos, −25 %). El +18,1 % (n 85) y el +18,7 % (n 90, día antes) de 2026 usaban temperaturas de otras ciudades. En 2024-25, con el sitio bueno, sigue en +18,0 % (n 307, z 3,50).
**Prueba pendiente, congelada**: `tiempo26.py` baja la previsión de 2026 en la sede buena; se aplica ≤ 10 °C → Menos (día antes y hora del partido) sin tocar nada. Mantiene la regla solo con ROI > 0; con ROI ≤ 0, a papel. Sin resultados mirados para esos partidos fríos.

## Sondeo de sófbol y árbitros (29/12/2026)
- **Sófbol:** 36 días de 2021-26, ningún partido con línea ni cuota en ESPN. Cerrado con esta fuente.
- **Árbitros de béisbol universitario:** ESPN no los da (error 500 en los cuatro partidos mirados, 2023-26, y no salen en el resumen). Cerrado con esta fuente.
- Las líneas de béisbol solo existen de mayo de 2023 en adelante; en 2026 faltan febrero y marzo. Hay alineaciones y jugadas, pero no lanzadores anunciados.
