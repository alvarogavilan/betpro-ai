# Tenis de mesa y esports: ¿hay algo como el viento de la NFL? (22-23/12/2026)

**Respuesta corta: no hay ninguna ventaja demostrada para apostar dinero.** Hay un efecto real y nuevo en tenis de mesa («mano caliente») que se
sigue en papel; en esports, ninguna idea aprueba.

Protocolo en `protocolo.py`, fijado antes de mirar: ENTRENO / ELEGIR / CIEGO por fecha, precio de una operación real posterior a la señal (o cuota
real de Smarkets), comisión incluida, una apuesta por partido y variante, error agrupado por partido. Aprueba con z > 1 en ENTRENO y ELEGIR, y en
CIEGO ROI > 0, z > 1,65, n ≥ 80 y corrección por número de variantes abiertas. El examen en papel del 27/12 (Polymarket después del 5/12 18:00 UTC)
no se ha abierto ni usado.

## Qué era nuevo
Tenis de mesa: cansancio y descanso, partidos repetidos entre los mismos jugadores, orden y racha en la sesión, hora, favorito que cae en directo,
WTT con operaciones reales, y Smarkets y Kalshi como fuentes de precio. Esports: partidos previos el mismo día, compra tras el fin real de cada mapa,
incoherencias entre mercados del mismo partido, LAN/online, parche, suplente, servidor, lado y primer pick, ventaja de oro por minuto.

## Resultados (ROI neto por unidad)

| Bloque (precio) | Variantes / evaluables | Pasan ENTRENO+ELEGIR (azar) | Aprueban |
|---|---|---|---|
| Setka Cup (Polymarket) | 101 / 7 | 0 (0,2) | 0 |
| TT Elite Series + Czech Liga Pro (Smarkets) | 92 / 84 | 4 (2,1) | 0 |
| WTT/ITTF (Polymarket) | 30 / 0 | sin muestra | 0 |
| Esports: mismo día, tras cada mapa, coherencia, LAN (Polymarket) | 514 / 291 | 5 (7,3) | 0 |
| LoL: lado y parche (Polymarket) | 33 / 33 | 1 (0,8) | 0 |
| Dota 2: oro, lado/pick, suplente, servidor, parche; parches CS2 (Polymarket) | 102 / 80 | 0 (2,0) | 0 |
| Réplica mano caliente (Kalshi) | 1 principal + 4 informativas | prueba única a ciegas | 0 |
| **Total** | **872 + réplica** | | **0** |

El «azar» supone margen cero; con el margen real se esperan menos.

| Variante más destacada | ENTRENO | ELEGIR | CIEGO |
|---|---|---|---|
| TT mano caliente, valor > 4 % (Smarkets) | +6,2 % n 480 z 1,58 | +6,9 % n 214 z 1,19 | +0,7 % n 157 z 0,10 |
| TT mano caliente, valor > 6 % (Smarkets) | +9,6 % n 373 z 2,16 | +6,4 % n 174 z 1,00 | +1,1 % n 118 z 0,14 |
| Bo5 con 2-0 del favorito → gana también el mapa 3 (+1 min) | +11,5 % n 94 z 2,13 | +13,4 % n 57 z 1,99 | −3,8 % n 68 z −0,54 |
| Total 3,5 mapas en Bo5, valor > 3 % frente a la serie | +21,0 % n 128 z 1,72 | +28,2 % n 95 z 1,95 | −16,3 % n 79 z −1,17 |
| LoL: ganador del mapa anterior y ahora en azul | +3,8 % n 568 z 1,08 | +6,5 % n 390 z 1,54 | −7,2 % n 139 z −1,05 |

## Tenis de mesa: la «mano caliente»
- El que acaba de jugar rinde más que el que lleva rato parado; el cansancio por partidos acumulados no se nota (z 0,2). En Setka Cup, sin precio,
  quien jugó hace ≤ 60 min contra uno parado ≥ 85 min gana el 52,5 % / 52,5 % / 51,6 % en las tres fases (n 10.448 / 10.779 / 2.325; z 5,1 / 5,2 / 1,6).
- En TT Elite y Czech Liga Pro el precio de Smarkets no lo recoge: el caliente gana 56,7 / 54,9 / 57,3 % y el precio decía 50,6 / 51,0 / 50,3 %
  (n 2.020 / 1.054 / 749; z ponderado 6,0 / 3,4 / 3,6).
- Pero el margen de Smarkets es del 10 %, y se come casi toda la ganancia: la regla no aprueba a ciegas (+0,7 %).
- En Setka con precio de Polymarket la réplica no gana (−1,9 % n 484 antes del ciego; −4,2 % n 643 en el ciego).
- **Réplica en Kalshi, la prueba decisiva** (`mesa_kalshi.py`; TT Elite Series, 11.043 partidos del 26/8 al 6/10, operaciones reales; regla congelada con
  Smarkets y prueba única anotada en `protocolo.py` antes de descargar): el efecto se repite (el caliente gana el 54,0 %, n 7.013, z 6,7), pero la
  regla deja **+0,9 % (n 1.091, z 0,36): no aprueba**. Mitades: −0,4 % y +2,2 %. Kalshi ya cobra casi todo el efecto: el caliente paga 0,545 y gana
  0,556 antes de comisión. Comprando antes (primera operación desde 30 min antes) sale +4,1 % (n 1.155, z 1,64): prueba secundaria, solo pista.
  TT Star Series: 4 apuestas, sin muestra.
- Conclusión: el efecto existe, pero no se ha visto un precio que lo pague con claridad. Lo normal es que en papel acabe cerca de cero.

**Regla exacta en papel (sin dinero ni Telegram), congelada:** `papel_mesa.py` y workflow `mesa-papel.yml`, que se lanza
a mano (la política del repo no admite programaciones nuevas); el registro de Smarkets guarda los datos solo, así que basta lanzarlo en febrero. Ganador del partido, a favor del
jugador que jugó hace ≤ 65 min si el rival lleva ≥ 20 min más parado o debuta ese día, solo si la cuota da valor > 4 % según el modelo congelado
(logit = 1,249·precio + 0,387 si ≤ 35 min, + 0,173 si 36-65 min, + 0,532 si el rival debuta). Cuentan solo partidos desde el 23/12/2026. Examen
único con las primeras 3.000 apuestas (~65 al día, unos 1.900 al mes; hacia mediados de febrero): pasa con ROI > 0 y z > 1,65.
Mercado equivalente en Bet365: «Tenis de mesa → Ganador del partido»; en Betfair Exchange, «Match Odds», casi sin dinero. La regla no está
comprobada a precios de Bet365. Aviso: son ligas de volumen con riesgo conocido de amaños, y las casas suelen limitar pronto a quien gana en ellas.

## Esports: por qué nada aprueba
- Fin de mapa: comprar al ganador o al perdedor del mapa 1, a 1 y 5 minutos, en serie y mapa siguiente, no da nada en 124 variantes evaluables.
- LoL, lado azul: gana 2,6 puntos más de lo que dice el precio en ENTRENO+ELEGIR, pero los costes se lo comen, y no es estable.
- Dota 2, ventaja de oro: con la hora bien calculada, el oro no añade nada al precio (z 1,1 a 1,6). El mercado lo recoge al momento.
- Suplente (n 129-149 en ENTRENO), servidor raro (n ≤ 20) y parches: sin efecto o sin muestra.

## Errores encontrados y corregidos (hubo falsas aprobadas)
Las tres correcciones se hicieron después de haber visto el CIEGO de la primera versión; por eso, aunque algo hubiera aprobado tras corregir, no
habría valido como examen limpio.
1. **Oro en Dota 2:** en la primera pasada «aprobaban» 15 variantes (+14 a +31 % a ciegas, z hasta 7,7). Era falso: la hora de inicio de OpenDota es la de la
   sala, antes del draft, unos 15 minutos antes de lo que ve el mercado. Se compraba antes de la señal. Comprando a +0, +5, +10, +15 y +20 min
   el ROI baja de +44 % a +27, +14, +4 y −2 %. Corregido: 0 pasan. La salida errónea queda en `salida_dota_con_fuga.txt`.
2. **Coherencia entre mercados:** «ganador del mapa 2 en Bo3» aprobaba (+17,5 % n 468 z 2,74) porque comparaba un precio viejo del mapa con uno posterior
   de la serie. Exigiendo orden temporal y la siguiente operación comprable, desaparece.
3. **LoL lado azul:** en la primera versión elegía el mapa de cada partido sin respetar el orden de juego (+9 % y +14 %, ciego −9,3 %). Corregido, tampoco pasa.

## Qué no se pudo probar
- Marcador set a set en directo de tenis de mesa, y TT Cup: no hay fuente gratuita y legal con marcador y precio.
- CS2 y Valorant: lado, veto y alineaciones (HLTV y similares prohíben la recogida automática); parches de Valorant.
- LoL: suplentes y oro al minuto 10/15 (la descarga pública de Oracle's Elixir se rechazó por límite de Google Drive).
- Equipos ya clasificados: no hay reglas y posiciones fiables por torneo. Viaje a LAN: solo se probó LAN frente a online por nombre de torneo.
- Esports con operaciones de Kalshi: hay muchas (CS2, LoL, Valorant, Dota 2), pero no se han descargado; todo lo de esports usa Polymarket.

Fuentes: Polymarket, Kalshi, registro propio de Smarkets, OpenDota, Leaguepedia vía gptilt/lol-esports-matches (CC BY-SA), noticias de Steam.
Reproducir: `carga_ops.py` → `esports_base.py` → `esports_series.py`, `esports_lol.py`, `esports_dota.py`; `mesa_setka.py`, `mesa_smarkets.py`, `mesa_wtt.py`, `mesa_kalshi.py`.

## Filas propuestas para la app (`merc-data`)
```json
[
["Tenis de mesa", "Mano caliente: jugó hace ≤65 min y el rival lleva ≥20 min más parado o debuta → ganador del partido (TT Elite Series, Czech Liga Pro)", "vigila", "6.139 partidos con cuota de Smarkets (9-22/12) y 11.043 con operaciones de Kalshi (26/8-6/10)", "El efecto es real, pero el precio se lo come: +0,7 % a ciegas en Smarkets (n 157) y +0,9 % en Kalshi (n 1.091, z 0,36). No aprobada. En papel desde el 23/12, examen a las 3.000 apuestas. Riesgo de amaños y límites de las casas"],
["Tenis de mesa", "Cansancio, repetidos, racha, hora y favorito que cae en directo (Setka Cup, WTT, TT Elite, Czech Liga Pro)", "no", "131 variantes en Polymarket y las de Smarkets (23/12)", "0 aprueban; en Setka y WTT casi no hay operaciones: solo 7 de 131 variantes tienen muestra"],
["Esports", "Directo tras cada mapa, varios partidos el mismo día, incoherencia entre mercados y LAN/online (CS2, LoL, Dota 2, Valorant…)", "no", "514 variantes con operaciones reales de Polymarket (23/12)", "0 aprueban; una «aprobada» comparaba precios de horas distintas y se corrigió"],
["Esports", "LoL lado azul y parche nuevo; Dota 2 ventaja de oro, lado, primer pick, suplente, servidor y parche; parches de CS2", "no", "135 variantes con operaciones reales de Polymarket (23/12)", "0 aprueban; el oro de Dota 2 parecía dar +14 a +31 %, pero era un error de hora de unos 15 min"],
["Esports", "CS2/Valorant: lado, veto y alineaciones; LoL suplentes y oro por minuto", "sindatos", "Sin fuente gratuita que permita la recogida automática (23/12)", "No probado"]
]
```
