# Béisbol universitario: entradas que no se juegan (30/12/2026, escrito ANTES de calcular ningún resultado)
Causa: el partido se corta si un equipo gana de 10 tras 7 entradas (norma de muchas conferencias) y el local que va ganando no batea la última. Lo desconocido: si la línea lo descuenta.
Aviso previo: `beisbol_universitario/comprobar.py` ya vio que los partidos cortados por paliza acaban con MÁS carreras de lo previsto (hay paliza porque se anota mucho). Por eso solo se usa lo que se sabe antes de empezar.
Datos: `beisbol_uni2/base.py` (2023-26, totales y ganador reales de ESPN). ENTRENO 2023-24, ELEGIR 2025, CIEGO 2026.
**Familias (22):**
1. Probabilidad del local sin margen (ganador) ≥ 65, 70, 75, 80, 85 % → Menos (5); ≤ 35, 30, 25 % → Más (3).
2. Favorito cualquiera ≥ 75, 80, 85 % con total ≥ mediana de la fase de ENTRENO → Menos y → Más (6).
3. Partidos previos de los dos equipos (temporada, solo días anteriores, ≥ 10 cada uno) con < 9 entradas: 20 % y 10 % más alto → Menos y → Más (4). Cortes de ENTRENO.
4. Segundo partido del mismo día entre los mismos → Menos y → Más; primero de los dos → Menos y → Más (4).
**Aprobar:** ENTRENO y ELEGIR con ROI > 0 y n ≥ 40 cada uno, z conjunta ≥ 2,5 (22 pruebas). Solo las que pasen se miran en CIEGO: ROI ≥ 3 %, n ≥ 80, z ≥ 1,65. Con menos casos, a papel. Apuesta anulada si empata con la línea. El CIEGO de las que no pasen no se calcula.

## Resultado (30/12/2026): NINGUNA APROBADA
5 de 22 llegan al CIEGO y ninguna lo pasa: local ≥ 65 % +0,6 % (n 345), ≥ 70 % no llegó, **≥ 75 % +4,3 % (n 126, z 0,52)**, ≥ 80 % −16,6 % (n 53); favorito ≥ 75 % con total ≥ 13,5 +13,3 % (n 67, z 1,18), ≥ 80 % −8,6 % (n 30).
Las 5 son casi los mismos partidos, no cinco pruebas. En 2023-25 «Menos» a cualquier partido ya ganaba un +5,3 % y un +2,8 % (en 2026, −3,1 %): parte de lo visto era eso, no los partidos cortos.
La familia 4 no se pudo probar: solo 5 dobles jornadas con línea en los años de elección.
