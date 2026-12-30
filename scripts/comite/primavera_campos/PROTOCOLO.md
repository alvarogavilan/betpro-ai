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
