# Patrones repetidos en Polymarket: protocolo (escrito el 22/12/2026 ANTES de mirar resultados)

**Datos.** Release `poly-operaciones` (solo lectura). A 22/12/2026 están descargados los 267.414 eventos del catálogo con volumen
(100 %): 263.322 partidos y 4.092 futuros. Solo se usan filas de TOMADOR. El run r7 (103.063 eventos al azar) es el que sirvió para
elegir los 5 patrones «vigila»; los runs r10, r11 y r13 (≈160.000 partidos) no los había mirado nadie.

**Foto de un comprador nuevo.** Por mercado y punto de control T (minutos respecto al inicio programado: −1440, −720, −360, −180, −60,
−30, −10; +10…+180 cada 10, 200, 220, 240, 270, 300) se guarda el estado con operaciones hasta T y se compra a la PRIMERA operación real
de tomador en ese sentido (comprar el lado, o vender el contrario = 1 − precio) de ≥5 $ posterior a T + 30 s (previo) o T + 60 s
(directo), con tope de 60 min (previo) o 10 min (directo). Coste por acción: precio + 0,01 + r·p·(1−p), r = el del catálogo o 0,05
(el actual), el mayor. Comprobaciones: precio medio de los primeros 100 $ y precio 120 s más tarde. Nulos a 0,50 incluidos.

**Unidad.** Una apuesta por mercado (la primera foto que cumple la regla); errores agrupados por partido (evento).

**1) Los 5 patrones** (lado con precio de entrada 0,60-0,80), solo con eventos FUERA de r7 y aparte los posteriores al 17/12:
A NBA `spreads` en directo · B fútbol `moneyline` «draw» lado No previo · C `soccer_halftime_result` «draw» No previo ·
D `tennis_match_totals` Under en directo · E esports `moneyline` en directo. Previo = foto de −10 min (y se enseñan −60, −360, −1440);
directo = primera foto que cumple. Confirma si ROI > 0 y z > 2,33 (Bonferroni de 5, una cola).

**2) Búsqueda masiva.** Por deporte, eventos ordenados por inicio: ENTRENO 50 %, ELEGIR 25 %, CIEGO 25 % (cuantiles de nº de eventos con
foto). Celdas = deporte × tipo de mercado × lado × fase/minuto × tramo de precio (0,05-0,95) × UNA o DOS condiciones de la lista (liga, hora, día,
movimiento 10 min/1 h/6 h/24 h/desde la apertura/desde el inicio, desequilibrio de flujo 10 min/1 h, grandes ≥500 $ frente a
pequeños <50 $, racha de operaciones del mismo sentido, volumen previo, rango de la última hora, línea, posición frente a los demás mercados del partido).
Mínimo 100/50/50 eventos por fase. Pasa ENTRENO+ELEGIR si ROI > 0 y z > 1 en los dos (z agrupado por evento). CIEGO: ROI > 0 y z > 1,65,
y BH 10 % sobre los p del CIEGO de todas las candidatas. Además, **azar de todo el proceso**: 200 repeticiones en las que cada partido multiplica
su residuo (pago − probabilidad calibrada de su deporte, fase y precio) por un peso aleatorio común a todo el partido (Mammen, conserva
la asimetría), y se repite entero ENTRENO→ELEGIR→CIEGO. Una regla aprueba solo si el número real de aprobadas y su z superan lo que da el azar (p < 0,05
frente al máximo por repetición) y aguanta las dos comprobaciones de precio.

**3) Entre mercados y entre casas.** (a) Modelo de goles ajustado con 1X2 y total principal de Polymarket → precio justo de los demás mercados
del mismo partido; se prueba si el desvío predice el resultado. (b) Fútbol europeo: Polymarket (última operación antes del corte
del viernes/martes) frente a las cuotas tempranas y de cierre de football-data (Bet365, Pinnacle, Betfair): ¿anticipa el cierre?, y ROI de
apostar en Bet365 a la cuota temprana cuando Polymarket da más probabilidad. (c) Polymarket frente a Smarkets con marca de tiempo (desde el 11/12).

## Corrección (22/12/2026, tras la 1.ª pasada de la búsqueda)
La 1.ª pasada destacaba «no habrá más goles» en fútbol. Era un error propio: los rasgos entre mercados (`c_fam`, `c_esc`, `c_s3`, `c_mml`) se
calculaban solo con mercados que tuvieron operaciones DESPUÉS de la foto, y «ninguna otra línea se movió» delata que no hubo gol. Desde
ahora la foto se guarda con el estado pasado aunque no haya operación posterior, y la varianza de cada celda no baja de la teórica
p(1−p) (sin esto, celdas caras sin pérdidas daban z enormes). Las reglas de aprobación no cambian; el CIEGO se ve por segunda vez solo por este fallo.
