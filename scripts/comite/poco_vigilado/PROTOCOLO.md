# Mercados poco vigilados: inventario y ocho reglas (01/01/2027, escrito antes de mirar ningún resultado con precio)
**Inventario (solo recuentos).** ESPN no da cuota de lacrosse, sóftbol, voleibol, hockey femenino ni ligas de invierno (0 de ~5.000 mirados); hockey universitario 309 partidos (2025), UFL 110. Polymarket: sin lacrosse universitario, hockey universitario ni béisbol latino apreciable. Kalshi sí, solo ganador y solo 2026: voleibol universitario femenino 1.277 partidos, hockey universitario 955, lacrosse universitario 444, Liga Mexicana de verano 419, ligas de invierno 669. Totales: solo desde el 16/12/2026 en invierno (132 partidos), UFL 19.
**Precio.** Compra (ask) de la última vela horaria cerrada ≥ 1 h antes del inicio (como mucho 24 h atrás), más comisión de Kalshi 0,07·p·(1−p). Se descarta si la suma de los dos asks > 1,15 o el ask no está entre 0,03 y 0,97. Resultado: la liquidación de Kalshi. Hora de inicio: ESPN o MLB StatsAPI.
**Fases.** Cada mercado, sus partidos por fecha en tercios: ENTRENO | ELEGIR | CIEGO. El ciego se abre solo si ROI > 0 y z > 1 en las dos primeras. Una sola temporada: aunque gane, con menos de 100 apuestas en ciego o sin segunda temporada es PAPEL, no dinero.
**Reglas (8, sin variantes):**
- L1 lacrosse: mal tiempo raro la víspera (GFS 12 UTC del día antes; viento ≥ 6 mph sobre lo normal del campus en ±15 días, o temperatura ≤ −6 °C bajo lo normal) → el no favorito. Causa: viento y frío estropean pase y tiro, menos goles, más azar. Antes se mira sin dinero si baja los goles (2024-26, ESPN).
- L2 lacrosse: un equipo jugó hace ≤ 3 días y el otro no → el descansado. Causa: piernas.
- H1 hockey universitario, mismo campo que ayer y mismos equipos → el que perdió ayer. Causa: el mercado exagera lo de anoche; ajustes de una noche para otra.
- H2 hockey universitario, total de ESPN: pista cuyos partidos anteriores (≥ 12, solo de antes) dan ≥ 0,5 goles menos/más de lo que dan los mismos equipos en otras pistas → Menos/Más. Causa: tamaño de la pista.
- M1 Liga Mexicana: visitante de ciudad < 1.000 m en campo ≥ 1.400 m, primer partido de la serie → local. Causa: altura sin aclimatar, bola que se mueve menos.
- W1 béisbol latino (Liga Mexicana + invierno): el visitante jugó ayer en OTRO campo y el local ayer jugó en casa o descansó → local. Causa: autobús de noche.
- V1 voleibol: un equipo lleva ≥ 2 partidos en las 48 h previas y el otro menos → el menos cargado. Causa: saltos acumulados.
- V2 voleibol: local a ≥ 1.400 m contra visitante de < 800 m → local. Causa: el saque y el pase se van largos con aire fino.
**Placebos.** L1: el mismo índice con la fecha desplazada 7 días. H1: el que GANÓ ayer. W1/M1/V1/V2: cualquier local o cualquier descansado en ese mercado. Azar: 2.000 repartos eligiendo el mismo número de partidos del mismo mercado y lado.
**También se informa** de cuánto falla la línea en cada mercado: Brier, pendiente de calibración, margen (suma de asks) y comprar todo local / no favorito.

## Novena regla, escrita tras ver la calibración global del voleibol (pendiente 1,26) y antes de mirarla por fases: el ciego ya no es limpio, así que como mucho es PAPEL
- V3 voleibol: el favorito con precio de compra entre 0,70 y 0,95 → favorito. Causa: a cinco sets la diferencia de nivel se acumula más de lo que pone el precio. Sin variantes.
- Placebo de la altura sin dinero (V2): el mismo ajuste con 1.000 grupos de 15 equipos al azar en vez de los 15 de altura.
