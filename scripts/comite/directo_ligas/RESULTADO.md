# Goles en directo por tipo de liga, a precio de compra real (23/12/2026)

**Ninguna regla pasa a dinero.** Queda una candidata seria para examinar con partidos nuevos.

14.880 partidos y 739.008 apuestas posibles de Polymarket; 14.716 familias (mercado × lado × minuto × marcador × tipo de liga × precio), 3.342 con muestra.
Pasan ENTRENO+ELEGIR 45 (azar 17) y aprueban el CIEGO 9 (azar 0,4), que son 6 ideas distintas. Todas son «Menos».

**Fallo corregido.** La primera versión quitaba la apuesta si caía un gol antes de la compra. El reloj tiene unos ±3 min de error y así se borraban derrotas del «Menos»:
salían 15 aprobadas en vez de 9 (`salida_con_filtro_malo.txt`).

## Examen con partidos del 10 al 22/12 (533 casados, reglas congeladas antes)
| Idea | n | ROI |
|---|---|---|
| 0-0 min 66 → Menos 3,5 | 4 | +3,4 % |
| 0-0 min 31 → Menos 1,5 en la 1.ª parte | 83 | −2,0 % |
| 0-0 min 51, Asia/África/Oceanía → Menos 2,5 | 17 | −5,6 % |
| 1 gol min 56 → Menos 3,5 | 91 | −4,5 % |
| **0-0 min 31, Asia/África/Oceanía → Menos 1,5** | 31 | **+18,1 % (z 0,91)** |
| 3 goles min 86, otras ligas → Menos 3,5 | 3 | +62,4 % |
| Las seis juntas | 229 | +0,4 % (z 0,11) |

## La candidata
Saudí, Japón, China, Australia, India, Sudáfrica y copas de Asia y África, 0-0 al minuto 31 → Menos de 1,5 goles en el partido.
Histórico +19,5 % (n 298, z 2,48), cuota media 2,56, acierta el 48 % y necesita el 41 %. Pagando 5 puntos peor, como en una casa: +7,9 % (z 1,13).
En contra: elegida entre miles, Arabia pesa mucho (+43 %) y Australia da 0; el mismo estado en las grandes ligas pierde −14,8 %.

**Examen fijado hoy:** solo esta regla, partidos desde el 23/12/2026, `examen.py` con los datos diarios. Aprueba con n ≥ 120, ROI > 0 y z > 1,65; se informa también del ROI pagando 5 puntos peor.

## «Un gol en la 1.ª parte»
Más de 1,5 en la 1.ª parte con un gol: pierde en 7 de los 9 tipos de liga (grandes −6,4 %, inferiores −4,0 %, Sudamérica −16,7 %). Más de 2,5: pierde en los 9.
En los partidos del 10 al 22/12 dio +8,6 % (n 438), pero no compensa el histórico.
