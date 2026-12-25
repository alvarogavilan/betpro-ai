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
