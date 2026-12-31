# Mercado de la tarjeta de un jugador: dónde se juega y a qué precio (31/12/2026, escrito antes de calcular)
Rama `agente-tarj-mercado`. Solo precios públicos: DraftKings (DK) por ESPN, Smarkets (registro propio), Kalshi, Polymarket. No se entra en webs de casas.
**Ya visto antes de escribir esto** (PROTOCOLO.md y ../../sustituto): en ago-dic 2026, titulares, última cuota: −31,3 % a todos; por tramo de cuota y por número de amarillas (tabla sin fases); un modelo cuota+ritmo propio falló a ciegas (−14 %). Por eso el CIEGO de aquí está a medias visto y un aprobado exigiría además papel nuevo.

## 0. Comprobación de fuga (antes de nada)
¿La «última» cuota de ESPN es previa o se movió durante el partido? Se compara apertura y última: si los que vieron tarjeta tienen bajadas que no tienen los demás, se usa la apertura y se dice.

## A. ¿Ajusta la casa al jugador apercibido? (sin resultados, no necesita fases)
log(cuota) con efecto fijo de jugador y de partido-equipo, tasa de tarjetas propia hasta ese día (encogida) y número de amarillas (0, 1, 2, 3, 4, 5+). Ligas de 5 amarillas: eng.1, eng.2 (hasta jornada 19 en la 1.ª), esp.1, ita.1, ger.1. Medida: hueco del 4 frente a la media de 3 y 5; error por remuestreo de jugadores. Control: las mismas cuentas en fra.1.
Después, resultado real entre cuota justa con 4 frente a 0-3 y 5+ (cociente real / implícita).

## B. ¿Dónde es menor el margen?
Titulares con cuota 1,05-60. Fases por fecha: **ENTRENO** abr-may 2026 (sin mirar) y ago-sep · **ELEGIR** 1/10-14/11 · **CIEGO** 15/11-21/12.
Cortes, y ninguno más: tramo de cuota (6), puesto (portero, central, lateral, medio defensivo/centro, medio ofensivo/extremo, delantero), liga (con ≥ 400 cuotas), equipo grande (20 % de más Elo) o resto, casa o fuera, favorito claro / igualado / no favorito (cuota 1X2), amarillas que lleva (0-5+), vio tarjeta en su último partido, movimiento de la cuota (baja ≥ 7 %, sube ≥ 7 %, quieta), árbitro (tercio de tarjetas por partido con memoria anterior), y jugadores a los que la casa infravaloró antes (quintil de real−implícita con encogimiento, solo pasado).
Cada corte: n, sale, implícita, ROI y z agrupado por partido. Pasa a CIEGO lo que tenga ROI > 0 y z > 1 en las dos primeras. Se informa también del margen aunque pierda, porque decide qué «cociente» necesita el modelo de la tarjeta forzada.
También con la regla «Sustituto+» de bet365.es y Betfair.es (si tu jugador sale, sigue con el que entra), que ya se midió en +17 % para tarjetas.

## C. Smarkets
«Player to be carded» previo: horquilla, dinero disponible, volumen, ligas; comparado con DK el mismo partido y jugador. Sirve para saber el margen real de DK sin esperar resultados.

## D. Cuota esperable en directo
Transfermarkt 2017-25, cinco grandes ligas + Portugal y Bélgica, titulares. λ = −ln(1−p) por jugador; k(m) = fracción de λ que queda desde el minuto m para uno que sigue en el campo y sin tarjeta, por nivel de p y por puesto, con el reparto real por minutos (incluido el descuento). La casa que «solo descuenta el tiempo» pagaría 1/(p_resto·(1+margen)), margen 10, 20 y 30 %. Cuota previa X → p = 1/(X·(1+M)) con el M que mida B para su tramo.
Se compara con la probabilidad de la jugada (×1,80 desde el 70) para ver si queda por encima de la cuota mínima.

## E. En directo de verdad
`vivo.py` desde Actions durante partidos reales: ¿ESPN trae «To Receive a Card» con el balón en juego, con qué proveedor y hasta qué minuto cambia? ¿Smarkets deja el mercado abierto en juego?

# Resultado (31/12/2026)
**0. Fuga:** no hay. El 94 % de las cuotas no se mueve entre apertura y última, y el movimiento es igual con tarjeta que sin ella.
**A. Apercibido (DraftKings).** Con 4 amarillas la cuota solo baja un 2,2 % más que con 3 o 5 (z −1,9): la casa apenas lo mira. Real / implícita: 0,75 con 0-3 (n 12.290), 0,65 con 4 (n 381, ±0,08), 0,74 con 5+ (n 113). Tener 4 amarillas, sin más, NO paga: ROI −33,8 %. El control de Francia (n 18 con 4) no vale por escaso.
**B. Margen.** 27.518 cuotas de titulares, 14,2 % acierta, ROI −31,3 % (−17,4 % con Sustituto+). 51 cortes: **ninguno gana ni en ENTRENO ni en ELEGIR juntos; ninguno pasa a CIEGO.** Menos malo: centrales −20 %, laterales −21 %, Premier −22 %, Championship −24 %, 3 amarillas −11 % (inestable). Peor: porteros −68 %, delanteros −44 %, Italia −43 %, cuotas ≥ 9 −50 %, equipos grandes −37 %. Árbitro: sin probar, solo 74 cuotas con historial suficiente.
**C. Smarkets** (26-30/12): solo Premier, Championship, Escocia y algún suelto. Premier: volumen mediano 952 £ por partido, unas 64 £ en la mejor compra, horquilla 16 %. Frente a DraftKings el mismo jugador (n 218): paga un 4 % más de mediana y un 18 % más en cuotas de 2 a 4. La probabilidad de DraftKings es 1,29 veces la media de Smarkets: confirma por otro camino el margen de ~30 %. Kalshi no tiene tarjetas de fútbol; Polymarket, solo «equipo con más tarjetas» del torneo.
**D. Cuota en directo:** salida_directo.txt. Cambio hecho tras la primera pasada: se quitan los porteros, porque inflaban el margen de las cuotas altas (92 % → ~40 %) y no son jugadores de esta idea. La jugada desde el 80 (datos ya vistos): n 329, acierto 10,9 % frente a 5,9 %, ×1,85 (z 3,9). Rendimiento según margen de la casa en directo: +59 % (10 %), +45 % (20 %), +34 % (30 %), +16 % (50 %), 0 % (75 %). El margen real en directo NO se conoce.
**E. En directo.** ESPN sí trae cuotas de jugador en juego (proveedor 200, «DraftKings - Live Odds»), con goleadores, pero **sin tarjetas** en el único partido escuchado (A-League, 31/12, minutos 39 a 61+). Las previas (proveedor 100) se quedan congeladas al empezar. En 120 partidos grandes ya jugados ESPN borra las de directo, así que hay que escuchar uno en juego: basta con tocar vivo.py y subirlo a esta rama durante el partido. «Bet 365» sale como proveedor 2000, sin cuotas de jugador.
**Reglas y ligas:** ligas_mercado.json.
