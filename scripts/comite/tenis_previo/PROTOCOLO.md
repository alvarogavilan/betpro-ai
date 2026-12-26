# Tenis antes del partido: velocidad de pista, estilo, memoria y condiciones (escrito el 25/12/2026, antes de mirar resultados)

## Terreno
ATP, WTA, Grand Slam, Challenger, WTA 125, clasificaciones, ITF, Copa Davis, UTR y **dobles** (los dobles no se habían probado nunca).
Mercados: ganador, total de juegos, total de sets, hándicap de sets y de juegos, 1.er set, partido completado y aces.

## Precios (solo reales y ejecutables)
- **Polymarket** (oct-2025 a dic-2026): primera compra real de ≥ 5 $ del lado elegido entre −120 y −1 min; coste p + 0,01 + 0,05·p(1−p).
- **Kalshi** (jun-2025 a dic-2026): precio de venta (ask) a la hora en punto anterior al inicio, con horquilla ≤ 0,06; coste ask + 0,07·p(1−p). Descarga propia nueva (`descarga_kalshi_previo.py`).
- No se usa `jugadores__tenis_cuotas_github.zip` (rascado de tennisexplorer / copia de tennis-data) ni tennis-data.co.uk (403).
  Tampoco `cuotas_atp_wta_2025_2026.parquet` para decidir: es un agregado sin origen declarado.
- Lo que apruebe se traduce a cuota mínima de Bet365/Betfair; el margen de Bet365 en tenis (5-6 %) es parecido al coste usado aquí (2-3 céntimos por contrato).

## Fases por fecha (las mismas que en tenis_fondo)
ENTRENO < 1/7/2026 ≤ ELEGIR < 1/10/2026 ≤ CIEGO. Una sola temporada larga, así que «mayoría de temporadas» se mide por meses.
Pasa: z > 1 en ENTRENO y en ELEGIR, con n ≥ 80 y ≥ 40. El CIEGO se abre una vez y solo para lo que pase.
Aprueba: ROI > 0 y z ≥ 2,4 en CIEGO con n ≥ 100, mayoría de meses en positivo, y aguanta umbrales vecinos, quitar los mejores torneos, precio un 3 % peor y 500 repartos al azar. Si Polymarket y Kalshi tienen la misma apuesta, tiene que ser positiva en las dos.

## Paso previo sin precio (Sackmann 2009-2026, no gasta examen)
Se mide si la causa física existe con cientos de miles de partidos: velocidad de cada torneo con aces y puntos de saque ganados, corregidos por quién jugó, usando solo ediciones acabadas ≥ 16 días antes. Una causa sin efecto físico no se prueba con dinero salvo que esté en la lista de abajo.

## Familias
- V1 pista rápida/lenta × quién saca mejor → ganador. V2 pista → juegos, sets y 1.er set (Más/Menos). V3 pista → hándicap.
- V4 cambio de velocidad entre el torneo anterior y este (sustituto medible de bola y pista): a quien le cambia el entorno y al rival no.
- V5 especialista: resultado pasado del jugador (menos lo que decía el Elo) en pistas de velocidad parecida.
- M1 memoria del jugador: media encogida de (resultado − precio) en sus partidos anteriores. M2 lo mismo para «Más juegos» y para ganar un set.
- M3 memoria del torneo/ciudad y del país. M4 enfrentamientos directos previos (Sackmann).
- D1 dobles: tramos de precio, nivel y sexo; compañero que jugó individuales ese día o acabó tarde.
- H1 horas reales de descanso (acabó tarde y juega pronto). H2 hora local (noche/mañana) × sacador.
- W1 viento, calor y humedad a la hora del partido (103 sedes) → juegos, sets, ganador por estilo.
- Z1 zurdo × superficie × mano del rival. R1 riesgo de retirada → «partido completado», ganador del rival y Menos juegos.
- K1 calibración por serie de Kalshi (totales, hándicap, marcador exacto, aces, dobles, Challenger).
Cada variante se prueba en los dos sentidos. Se cuenta todo lo probado.

## Ampliación 1 (26/12/2026, antes de calcular ninguna de estas; el CIEGO sigue cerrado)
Primera pasada con Polymarket: 15 familias, 1.884 variantes (642 con muestra), pasan 0 en ENTRENO+ELEGIR. Se añaden memorias largas (Sackmann 2009-2026 + marcadores de Polymarket, siempre con partidos anteriores):
- N1 «arranque»: gana el 1.er set más/menos de lo que toca por su nivel → 1.er set. N2 costumbre de ir a 3 sets de los dos → sets y hándicap ±1,5. N3 costumbre de partidos largos (juegos − esperados) → total de juegos.
- N4 memoria contra zurdos. N5 memoria del jugador en esa ciudad (ediciones anteriores). N6 cinco sets. N7 suerte reciente: gana más partidos de los que tocan por juegos ganados → en contra.
- N8 nombre famoso: mejor ranking histórico ≤ 20 y hoy > 60 → en contra. N9 revancha: jugaron hace ≤ 60 días. N10 después de una gran sorpresa.
- Índice único I = (diferencia de log-aces al saque) × (log-velocidad de la ciudad), umbrales 0,10 / 0,15 / 0,25, a favor de quien beneficia la pista. Y «≥2-0 en directos» en contra. Las dos se miran también en Kalshi con las mismas fases.
- Dobles: precio casi solo desde mayo de 2026, así que llevan fases propias por fecha: 50 / 25 / 25 % de los partidos.

## Antes de abrir el CIEGO (26/12/2026)
Recuento definitivo en `salida/`: 3.434 variantes distintas con las dos fuentes juntas (3.154 solo Polymarket, 2.166 solo Kalshi). Corregido un sesgo: «favorito» se definía con el precio de −1 min (posterior a la compra) y fabricaba +56 %; ahora es el de −120 min.
Se abre una sola vez para las 5 que pasan: «rinde menos en esta ciudad → en contra» [principal]; «más aces en pista lenta → en contra» [principal]; «viento ≥ 15 km/h, contra el favorito» [ITF]; «humedad ≥ 75 %, favorito gana el 1.er set» (todos y [principal]).

## Cierre (26/12/2026): no aprueba nada
Las 5 candidatas fallan a ciegas (−2,0 a −22,9 %; `salida/`). Pasaron 5 donde por azar se esperaban unas 30: el coste pesa más que cualquier señal.
Hipótesis para papel, con su CIEGO **sin abrir** porque no pasó ENTRENO: índice pista × saque ≥ 0,25 → a favor del beneficiado (`examen.py`, familia I). Contra el precio medio +4,7 pp (n 579, z 2,5), pero con coste +1,2 % (n 360, z 0,2) y +12,8 % (n 149, z 1,5).
Reproducir: `velocidad.py` → `fisico.py`; `kalshi_prep.py` → `tabla.py` → `examen.py` (FUENTE=P|K|PK, TIEMPO=…) y `sin_coste.py`. Datos: release `tenis-fondo` (kalshi_previo, kalshi_set1, tiempo_ciudades).
