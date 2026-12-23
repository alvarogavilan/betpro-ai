# Deportes menores (23/12/2026)

**Conclusión: ninguna ventaja aprobada.** 832 reglas probadas con precio real. Pasaron el filtro previo 4 y ninguna superó el ciego con las condiciones del protocolo. Lo más parecido al viento de la NFL es la AFL con viento fuerte (≥15 mph → Menos), que queda en papel.

## Qué era nuevo
- La fuente pública de Betfair Data Scientists **sí trae totales y hándicaps reales de AFL y NRL 2021-26** (el estudio del 15/12 los daba por inexistentes): 1.288 y 1.235 partidos con línea principal, margen mediano del 1,5 % y 2,1 % a un minuto del inicio.
- Primer estudio con precio de mercados derivados de AFL/NRL, críquet BBL/WBBL (líneas de carreras), totales de rugby en Smarkets, balonmano, vóley, pickleball y críquet en Kalshi.

## Recuento
| Fuente | Reglas | Pasan ENTRENO+ELEGIR | Ciego con z>1,65 (n≥40) | Esperadas por azar | Tras corregir |
|---|---|---|---|---|---|
| Betfair AFL/NRL/AFLW | 485 | 1 | 3 de 310 (ninguna era candidata) | 15 | 0 |
| Betfair BBL/WBBL | 165 | 0 | 5 de 102 (ninguna era candidata) | 5 | 0 (*) |
| Polymarket (rugby, críquet, vóley, balonmano, AFL, pickleball) | 110 | 3 | 0 de 22 | 1 | 0 |
| Smarkets (9-22/12) | 57 | 0 | 0 | – | 0 |
| Kalshi críquet (11-21/12) | 15 | 0 | 0 | – | 0 |

(*) «Tied Match: No» a 1,02 pasa la corrección solo porque en el ciego no hubo ningún empate y la varianza sale casi nula; pierde en ENTRENO y ELEGIR.

## Lo mejor (apuesta plana, comisión incluida)
| Regla | ENTRENO | ELEGIR | CIEGO | Todo | Veredicto |
|---|---|---|---|---|---|
| NRL, primeras 4 semanas, Menos (cuota 1,95) | 56 · +18,7 % · z 1,5 | 59 · +22,4 % · z 1,9 | 59 · +7,1 % · z 0,6 | 174 · +16,0 % | no aprueba → papel |
| AFL, viento ≥15 mph, Menos (1,94) | 38 · +30,0 % · z 2,1 | 32 · +0,3 % · z 0,0 | 10 · +11,6 % · z 0,4 | 80 · +15,8 % · z 1,5 | no aprueba → papel |
| AFL, lluvia ≥1 mm, Menos | 26 · −4,1 % | 19 · −19,1 % | 21 · +26,2 % · z 1,3 | 66 · +1,3 % | no |
| NRL, lluvia ≥1 mm, Menos | 24 · −31,6 % | 18 · −4,7 % | 31 · −8,6 % | 73 · −15,2 % | no: la línea ya baja de más |
| Rugby union, «No» al empate, Polymarket (0,98) | 111 · +2,9 % · z 1,2 | 45 · +0,8 % · z 7,1 | 30 · −1,2 % · z −0,3 | | no |
| Top 14, «No» al empate, Polymarket (0,99) | 24 · +1,0 % | 15 · +0,4 % | 12 · +3,0 % | | no: muestra mínima y ningún empate |
| Mejor bateador «No» al empate, Polymarket | 35 · +1,8 % | 18 · +142 % | 10 · +25,8 % | | no: 63 partidos y operaciones de pocos dólares |
| Balonmano, empate, Smarkets | 120 · +9 % · z 0,3 | 60 · +61 % · z 1,3 | 59 · −30 % · z −0,9 | 239 · +12,6 % · z 0,6 | papel |

- El tiempo ya está en la línea australiana: con lluvia, la línea de AFL baja de 168 a 157 puntos y se anotan 155; con viento ≥15 mph baja a 159,5 y se anotan 155.
- El tiempo es el real (ERA5, hipódromo más cercano, mediana 5-8 km), no la previsión: es un **techo**. Contraste: en el estadio con techo (Marvel), viento ≥12 mph y Menos da −13 % en 54 partidos.
- AFL «viento ≥18 mph» da +27 % en 31 partidos, pero se miró después del ciego: no cuenta como prueba.

## En papel desde hoy (reglas exactas)
1. **AFL viento** (sin registro automático; se mide cuando Betfair publique la temporada 2027): estadio sin techo, viento medio de la hora de inicio y las 2 siguientes ≥15 mph → Menos en «Total Points», línea más cercana a cuota 2,00, a −1 min. Unas 13 al año.
2. **NRL inicio** (`RL-NRL-INICIO-MENOS`, laboratorio): partidos de marzo → Menos en la línea principal. Unas 29 al año. Solo se medirá si Smarkets ofrece la NRL.
3. **Rugby union con ≤12 °C** (`RU-TEMPLADO-FRIO-MENOS`, laboratorio): Menos en la línea principal. El «Más» perdió −21 % en 63 partidos de Smarkets; el «Menos», −4 %.
4. Balonmano empate, críquet local y vóley favorito (`reglas_papel.json`, medido por `papel_menores.py` sobre el registro de Smarkets que ya corre).

El parche del laboratorio añade 2 hipótesis y una ventana de fechas opcional en `liga_ok`. Las 54 hipótesis anteriores no cambian y su informe sale idéntico.

## Trampas encontradas
- Betfair 2021-22: `MARKET_TYPE` vacío e `IS_WINNER` marca ganadores a los dos lados de una línea; en «1st Innings Runs», todas las escalas (daba +1.000 %). Se liquida con el marcador, contrastado con ESPN.
- Registro LIBRO, Kalshi: `inicio` es el **final previsto** (3-8 h después del comienzo). Usado tal cual mezcla precios en juego. La hora buena está en el ticker (hora de Nueva York).
- Mercados «Line» de Betfair: el precio es la línea. Se compra el Más en el extremo alto y el Menos en el bajo.
- Smarkets no guarda las selecciones que mueren antes del final: se cuentan como perdidas (aquí solo afectaba a una).

## Lo que no se pudo probar
- AFL/NRL con **previsión** en vez de tiempo real, e históricos de Kalshi de rugby/AFL/NRL: hacía falta un workflow nuevo en `main`; el entorno bloqueó esa fusión y no se insistió.
- Bádminton, squash, pádel, futsal, floorball, bandy, waterpolo, curling, bolos, softball, hurling y fútbol gaélico, sumo, petanca, netball: no hay precio gratuito ni histórico ni en los tres registros propios.
- Descartadas por margen: balonmano en Smarkets (15 %) y vóley (8 %).

## Desviaciones del protocolo
- No se probaron rachas, rocío, viaje del visitante ni State of Origin (sin rachas ni humedad en el archivo de tiempo, o sin dato fiable). Se usó ERA5 en todos los años, no previsión.
- Se añadió, antes de mirar el ciego, un mínimo de 15 partidos en ENTRENO y en ELEGIR para ser candidata.
- La liquidación de 2021-22 se corrigió antes de mirar el ciego (ver «Trampas»).

## Inventario
Oferta de las casas: conocimiento público, sin entrar en sus webs; puede variar por país y fecha. «Hoy»: Smarkets 9-22/12, Polymarket y Kalshi 11-21/12 según los registros propios.

| Deporte | Bet365 | Betfair Ex. | Estudiado | Precio histórico gratis | Hoy: Smarkets | Polymarket | Kalshi | Estado |
|---|---|---|---|---|---|---|---|---|
| Fútbol | sí | sí | sí | sí | sí | sí | sí | otro agente |
| Baloncesto (NBA, NCAA, Europa) | sí | sí | sí | sí | sí | sí | sí | otro agente |
| Tenis | sí | sí | sí | sí | sí | sí | sí | otro agente |
| Fútbol americano | sí | sí | sí | sí | sí | sí | sí | viento NFL en uso |
| UFL | sí | parcial | no | no | fuera de temporada | no visto | no visto | sin datos |
| CFL | sí | parcial | sí | no gratuito fiable | fuera de temporada | no visto | no visto | no |
| Béisbol (MLB, KBO, NPB, invierno) | sí | sí | sí | MLB sí | fuera de temporada | fuera de temporada | ligas de invierno | otro agente |
| Hockey hielo | sí | sí | sí | sí | sí | sí | sí | otro agente |
| Golf | sí | sí | sí | parcial | no visto | sí | sí | otro agente |
| Caballos y galgos | sí | sí | sí | sí | sí | no visto | no visto | otro agente |
| Boxeo y MMA | sí | sí | sí | UFC sí | sí | sí | sí | otro agente |
| Dardos | sí | sí | sí | no | sí | sí | sí | otro agente |
| Snooker | sí | sí | sí | no | sí | no visto | no visto | otro agente |
| Tenis de mesa | sí | parcial | sí | Polymarket | sí | sí | no visto | otro agente |
| Esports | sí | sí | sí | Polymarket | sí | sí | sí | otro agente |
| F1, motos y NASCAR | sí | sí | sí | parcial | no visto | sí | sí | papel |
| Ciclismo | sí | sí | sí | parcial | no visto | fuera de temporada | fuera de temporada | papel |
| **AFL / AFLW** | sí | sí | **hoy** | **sí, Betfair 2021-26** | fuera de temporada | fuera de temporada | no visto | vigila (viento) |
| **NRL / Super League** | sí | sí | **hoy** | **sí, Betfair 2021-26** | fuera de temporada | fuera de temporada | no visto | vigila (marzo) |
| **Rugby union** | sí | sí | **hoy** | Polymarket 2025-26 | sí (con totales) | sí | URC y Premiership | registra |
| **Críquet** (incl. femenino, T20 menor, T10) | sí | sí | **hoy** | Betfair BBL/WBBL, Polymarket | sí | sí | sí | no |
| **Balonmano** | sí | parcial | **hoy** | Polymarket, mínimo | sí | sí | no visto | registra |
| **Voleibol** | sí | parcial | **hoy** | Polymarket, mínimo | sí | sí | no visto | registra |
| Vóley playa | sí | parcial | antes | no | no visto | no visto | solo clasificación olímpica | sin datos |
| **Pickleball** | parcial | no | **hoy** | Polymarket 2025-26 | no visto | sí | no visto | no |
| Lacrosse (NLL, PLL) | parcial | no | hoy, 5 partidos | no | no visto | 1 evento | NLL | sin muestra |
| Ajedrez | especiales | especiales | no | Polymarket (Titled Tuesday) | no visto | no visto | sí, futuros | sin precio por partida útil |
| Surf | parcial | no | antes | parcial | no visto | no visto | sí | sin muestra |
| Esquí, biatlón, saltos | sí | parcial | antes | no | no visto | no visto | no visto | papel |
| Hurling y fútbol gaélico | sí | sí | antes (sin precio) | no | fuera de temporada | no visto | no visto | sin datos |
| Waterpolo | sí | parcial | antes (sin precio) | no | no visto | no visto | no visto | sin datos |
| Bádminton, squash, pádel | sí | parcial | no | no | no visto | no visto | no visto | sin datos |
| Futsal, floorball, bandy | sí | parcial | no | no | no visto | no visto | no visto | sin datos |
| Curling | sí | parcial | no | no | no visto | no visto | no visto | sin datos |
| Bolos (bowls), petanca | parcial | parcial | no | no | no visto | no visto | no visto | sin datos |
| Softball | parcial | no | no | no | no visto | no visto | solo clasificación olímpica | sin datos |
| Netball | parcial | parcial | no | no | no visto | no visto | no visto | sin datos |
| Sumo | parcial | no | no | no | no visto | no visto | no visto | sin datos |
| Vela, remo, atletismo, natación | parcial | parcial | antes (sin precio) | no | no visto | no visto | no visto | sin datos |
| Virtuales y e-soccer | sí | no | sí | registro propio | no visto | no visto | e-soccer | vigila |

## Reproducir
`analisis/` (0-10, en orden; rutas de trabajo dentro de cada fichero). Aviso a otros agentes: la misma fuente de Betfair trae NBL/WNBL y A-League.

```json
[
 ["AFL","Viento ≥15 mph → Menos puntos","vigila","80 partidos Betfair 2021-26","+15,8 % en total, ciego +11,6 % con solo 10 partidos: no aprueba"],
 ["AFL","Lluvia → Menos puntos","no","66 partidos Betfair 2021-26","+1,3 %: la línea ya baja 11 puntos"],
 ["NRL","Primeras 4 semanas → Menos puntos","vigila","174 partidos Betfair 2021-26","+16,0 % en total, ciego +7,1 % (z 0,6): no aprueba"],
 ["NRL","Lluvia → Menos puntos","no","73 partidos Betfair 2021-26","−15,2 %"],
 ["AFL y NRL","Hándicap, descanso, favoritos y mercados derivados","no","449 reglas Betfair 2021-26","ninguna aprueba"],
 ["Críquet","Carreras, seises, bateador, empate y sorteo (BBL/WBBL)","no","165 reglas Betfair 2020-26","ninguna aprueba"],
 ["Críquet","Ganador, sorteo y femenino/T10 en Polymarket y Kalshi","no","2.427 partidos Polymarket y 235 Kalshi","ninguna aprueba"],
 ["Rugby union","Menos puntos con 12 °C o menos","registra","63 partidos Smarkets","Menos −4 %, Más −21 %: se mide en papel"],
 ["Balonmano","Empate","registra","239 partidos Smarkets","+12,6 % con z 0,6; ciego −30 %"],
 ["Voleibol","Favorito, local y totales","registra","75 partidos Smarkets y 113 Polymarket","favorito −3 %"],
 ["Pickleball","Ganador","no","216 partidos Polymarket","ninguna aprueba"],
 ["Bádminton, squash, pádel, futsal, floorball, bandy, waterpolo, curling, bolos, softball, sumo, gaélico","Cualquiera","sindatos","—","sin precio gratuito"]
]
```
