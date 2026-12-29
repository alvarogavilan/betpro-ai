# MLB: ¿a qué más llega tarde la línea de apertura? (29/12/2026, escrito antes de mirar)
Causa: la regla del calor gana porque la apertura no recoge lo que el cierre sí. Busco otras cosas públicas la víspera que muevan la línea.
Datos: `mlb_ap.pkl.todos` (apertura, cierre y resultado). ENTRENO 2011-15 · ELEGIR 2016-19 y 2021 · CIEGO 2024-26. 2022-23 sin apertura, 2020 fuera. Temporada regular, 9 entradas programadas, apertura entre 5 y 16. Apuesta a la cuota de apertura.
Rasgos (solo días anteriores): 1 cierre de ayer de la misma serie − apertura de hoy; 2 carreras de ayer − su línea en la misma serie; 3 entradas de más de los dos equipos en 2 días; 4 carreras encajadas por los dos en 3 días − líneas; 5 (carreras − cierre) de los dos en 10 partidos; 6 memoria del estadio en la temporada, S/(n+20); 7 memoria del árbitro de carrera, S/(n+40); 8 (carreras − cierre) de la liga en 14 días; 9 (cierre − apertura) de la liga en 7 días; 10 día tras noche.
Variantes (28): cada rasgo, 10 % alto → Más y 10 % bajo → Menos, y al revés no se prueba salvo en 1-5 si el signo de ENTRENO lo pide (el signo se fija en ENTRENO): 20. Modelo A, regresión de (cierre − apertura), y modelo B, de (carreras − apertura), 5 % y 10 % de cada lado: 8.
Pasa a ciegas: ROI > 0 con z ≥ 1 en ENTRENO y ROI > 0 en ELEGIR. **Aprueba**: a ciegas ROI ≥ 3 % y z ≥ 2,13, n ≥ 100, sin el calor (quitando las apuestas de esa regla sigue > 0), y con la cuota un 3 % peor > 0.

## Intento de tumbarlo (escrito tras ver el resultado, antes de estas pruebas)
Principal: modelo B, 10 %, Menos. Se cae si: a) la ganancia sale de aperturas raras (|cierre − apertura| ≥ 2); b) z por días < 2; c) media carrera peor ≤ −2 %; d) no gana en Kalshi 2026 a precio real de cuando se puede apostar; e) quitando r1 y r2 (o usando solo r6) cambia de signo; f) solo gana en uno de los tres años.

## La misma idea en otros deportes (escrito antes de mirar)
Datos: `mapa/base.pkl` (91 ligas). Partido entre los mismos dos equipos ≤ 4 días después del anterior. a = línea anterior − línea de hoy; b = puntos de ayer − su línea. Puntuación = a/sd + b/sd (sd de cada liga en su primera mitad). 20 % bajo → Menos, 20 % alto → Más. Con la apertura si la hay (y aparte con el cierre). Por deporte (sin MLB): mitad antigua / cuarto / cuarto último. Mismo listón que arriba con n ≥ 100 a ciegas.

## Resultado (29/12/2026): NO APRUEBA. En papel hasta julio de 2027
- Modelo B, 10 % → Menos a la apertura: +5,3 % (n 1.198) · +6,9 % (1.217) · a ciegas +13,0 % (831, z 4,06); 12 de 13 años en verde. Pero el 14 % de esas señales tiene aperturas de ESPN dudosas (casi todas de 2025): sin ellas +9,6 %, y contra el cierre +2,5 / +4,9 / +5,4 % (z 1,67).
- Precio real de Kalshi, 2026, las 236 señales: +6,3 % a 18 h (188), +0,7 % a 12 h, −0,4 % a 9 h, +2,9 % a 6 h, −0,2 % a 1 h; z < 1 siempre. Una carrera más segura (cuota 1,63): +3 a +5 %, z < 1. El resto de partidos pierde un 6-7 %: el efecto existe, pero apenas paga la comisión.
- Kalshi no tenía precios de 2025, así que ese año, el mejor, no se puede comprobar.
- Otros deportes con series: 0 aprueban (`salida_otros.txt`). La regla del calor se ha repasado sin aperturas dudosas y aguanta (+13,7 % y +15,8 %; al cierre +9,5 %).
- **Regla fijada para 2027:** los mismos coeficientes de `estudio.py` (ENTRENO 2011-15) y el mismo corte. Examen el 02/07/2027 con partidos de 2027: precio real 12 h antes en la línea central; aprueba con n ≥ 100, ROI > 0 y, sumando 2026, z ≥ 1,65.
