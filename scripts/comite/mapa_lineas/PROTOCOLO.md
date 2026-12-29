# Mapa de líneas flojas (26/12/2026; escrito antes de descargar o mirar nada)
**Idea.** En vez de probar ideas a ciegas en cualquier liga, medir primero dónde se equivoca más la línea y buscar causas solo ahí.
## 1. Censo
`censo.py`: todas las ligas de `sports.core.api.espn.com`, por año, con una muestra de partidos repartida: cuántos traen total, hándicap o ganador con cuota.
## 2. Medidas (solo la PRIMERA MITAD de fechas de cada liga; la segunda no se mira en el mapa)
Una línea por partido: la de la casa con más partidos ese año, previa y no «Live». Residuo = resultado − línea justa; línea justa = línea + σ·Φ⁻¹(prob. de Más sin margen) cuando hay dos cuotas (σ = desviación del residuo), o la línea tal cual si no las hay.
Igual para el hándicap (margen local) y, donde solo hay ganador (fútbol), prob. de victoria local sin margen.
- **Sesgo**: media del residuo; % de Más; % que cubre el local; % que cubre el favorito; ROI a la cuota real (1,87 si falta, avisado).
- **Modelo sencillo**: medias a favor y en contra de cada equipo, solo con partidos anteriores de la misma temporada, encogidas con 6 partidos hacia la media de la liga. Error típico de la línea frente al del modelo, y pendiente de (resultado − línea) sobre (modelo − línea) con error agrupado por día.
- **Persistencia** por sede, equipo, árbitro y mes: pendiente del residuo sobre la media encogida (k = 10) de los residuos ANTERIORES del mismo grupo.
## 3. Índice de flojedad
F = suma de max(0, z² − 1)/n sobre las medidas de un mercado: estimación de la parte del residuo que se podía prever. Con cuota 1,91 hace falta una correlación ≈ 0,074, o sea **F ≈ 0,0055**, para ganar apostando a todo. Se ordena por F y se da también la mayor |z|; con n pequeña F es ruidoso y se avisa. Mínimo 300 partidos con línea.
Precisiones hechas mientras bajaban los datos (solo de medida, sin mirar la segunda mitad): en goles la línea justa es la media de Poisson que da la probabilidad sin margen; el sesgo Más/Menos se mide en aciertos − probabilidad; la memoria (sede, equipo, árbitro, mes) solo suma a F si persiste (z > 0); los lados de la cuota del béisbol universitario vienen cambiados en ESPN y se giran.
## 4. Las cinco más flojas sin trabajar
Para cada una se escribirá AQUÍ, antes de mirar resultados por causa, la lista exacta de causas y variantes. Fases por fecha: ENTRENO = primera mitad (la del mapa), ELEGIR = siguiente cuarto, CIEGO = último cuarto, una sola vez. Listón: el de las normas comunes (ROI > 0 y z ≥ 2 en ciego, n ≥ 100, mayoría de años, vecinos, cuota −3 %, medio punto, sin 3 mejores días, 500 repartos).

# Fase 4: protocolo de causas (29/12/2026; escrito y subido antes de calcular ninguna de estas apuestas)
**Qué se ha visto ya:** solo la tabla `mapa.csv` (primera mitad de cada liga). Así que ENTRENO ya está mirado en bloque y sale favorable por construcción: la prueba de verdad es ELEGIR y CIEGO.
**Elección.** Por F, con F por encima del 95 % del azar, ≥ 300 partidos con línea, sin prórrogas perdidas. Se saltan: usa.usl.l1, conmebol.sudamericana, chn.1 y per.1 (las lleva el estudio de verano), béisbol universitario (trabajado) y rus.1 (sin líneas desde abril de 2024). Quedan **nba-pretemporada, tur.1, esp.w.1, por.1, rsa.1**; y de propina **ncaaw (total)**, la única sin trabajar por esta vía con muestra grande. fra.1 (total) queda anotada, no se prueba.
**Fases** por liga: ENTRENO hasta la mediana de fechas, ELEGIR hasta el 75 %, CIEGO el resto. Precio: la cuota de la casa de `base.py` (una casa, no la mejor); si falta, 1,87. Probabilidad p = sin margen, proporcional. Gana/pierde a los 90 minutos en fútbol.
| | Causa | Variantes |
|---|---|---|
| A. NBA pretemporada | Hay entrenadores que se la toman en serio todos los años; las rotaciones cansan | A1/A2 memoria de margen (residuo del hándicap, k=10, días anteriores) local − visitante ≥ 1 / ≥ 0,5 punto → ese equipo al hándicap; A3 un equipo jugó ayer y el otro no → contra él al hándicap; A4 primeros 6 días → Menos; A5 últimos 5 días → Más |
| B. Turquía | El público paga de más por la sorpresa y persigue la racha de goles | B1/B2 favorito p ≥ 0,50 / 0,60 a ganar; B3/B4 contra la forma: modelo − línea ≥ +0,40 / +0,25 → Menos, ≤ −0,40 / −0,25 → Más; B5 Galatasaray, Fenerbahce, Besiktas y Trabzonspor contra el resto, a ganar |
| C. Portugal | Igual; distancia enorme entre los tres grandes y el resto | C1/C2 favorito p ≥ 0,50 / 0,60; C3 Benfica, Porto y Sporting contra el resto |
| D. España femenina | Sin apenas público, el campo propio pesa menos de lo que pone la línea | D1 visitante a ganar, siempre; D2 visitante con p ≥ 0,30; D3 visitante al hándicap; D4 favorito p ≥ 0,60 |
| E. Sudáfrica | Liga de muy pocos goles; altitud del Highveld | E1 Menos siempre; E2 Menos con línea ≥ 2,5; E3 Menos en sedes ≥ 1.200 m (Johannesburgo, Pretoria, Soweto, Bloemfontein, Polokwane) |
| F. NCAAB femenino, total | La casa mira poco el ritmo de cada equipo | F1/F2/F3 memoria del total (residuo, k=10) sumada de los dos equipos ≥ +2/+3/+4 → Más, ≤ −2/−3/−4 → Menos; F4 memoria de la pista ±2 igual; F5 noviembre → Más |
| G. Conjunto | Favorito mal pagado en las 12 ligas de fútbol con z_favorito > 2 en el mapa (tur, sudamericana, chn, per, ind, esp.w, por, libertadores, crc, ksa, ita.2, ita.1) | G1/G2 favorito p ≥ 0,60 / 0,70 a ganar, fases por la fecha de cada liga |
**27 variantes.** Pasa a CIEGO la que tenga ROI > 0 y z > 1 en ENTRENO y en ELEGIR. Ciego una vez. Listón de las normas comunes, más placebo (repartos al azar dentro de la misma liga y fase).
**Réplica independiente** para B1, B2, B5, C1, C2, C3, solo si pasan a ciego: football-data (T1 y P1, cuota de Bet365), temporadas anteriores a los datos de ESPN; se mira después del ciego y con las mismas reglas.

## Resultado de la fase 4 (29/12/2026): 0 de 27 pasan; el CIEGO no se ha abierto
Salida en `salida_causas.txt`. Lo que salía bien en ENTRENO se da la vuelta en ELEGIR (favoritos en Portugal +5,9 % → −4,1 %; 12 ligas +3,1 % → −3,3 %; Turquía «contra la forma» +12,8 % → −13,3 %).
## Comprobación del propio mapa (añadida después, exploratoria; escrita antes de calcularla)
Para saber si el mapa sirve de guía se repiten las mismas medidas en el tercer cuarto (ELEGIR) de cada liga. El último cuarto no se toca. Se da la correlación entre las z de las dos partes, y se marca «repite» la medida con |z| ≥ 2 en la primera mitad y z del mismo signo ≥ 1 en el tercer cuarto. Por azar repetiría un 16 %.
**Resultado de la comprobación:** correlación 0,26 (936 medidas); de 74 medidas fuertes repiten 30 (por azar 12). El mapa orienta. Lista en `salida_mapa.txt` y columna `repite` de `mapa.csv`.

# Segunda y última ronda (29/12/2026; escrita antes de calcularla; el CIEGO sigue sin abrir)
Solo señales que repiten y no están ya en uso (fuera: pista y árbitros del NCAAB masculino, béisbol universitario). ELEGIR ya está visto en parte, así que la única prueba limpia es el CIEGO. Mismas fases, precio y listón.
| | Causa | Variantes |
|---|---|---|
| H1 | NCAAB femenino, total: aros, luz y ritmo de cada pista y equipo, árbitros; la casa los sigue poco. Regresión ajustada SOLO en ENTRENO: residuo sobre memoria de pista + memoria de los dos equipos + memoria de árbitros + noviembre | ventaja prevista ≥ 2 / 3 / 4 puntos a cada lado (3) |
| H2 | Francia Ligue 1, total: estilo de equipo que la línea no recoge (memoria de los dos equipos, k=10) | suma ≥ +0,20 / +0,30 → Más, ≤ −0,20 / −0,30 → Menos (2) |
| H3 | NCAAB masculino, ganador: el público paga la sorpresa | favorito p ≥ 0,80 / 0,90; local favorito p ≥ 0,80 (3) |
| H4 | México, 2.ª división, ganador: altitud y viajes, local corto de precio | local siempre (1) |
| H5 | Favorito a ganar en las 7 ligas donde repite (tur, ksa, ita.2, ita.1, crc, por, libertadores) | p ≥ 0,50 / 0,60 (2) |
**11 variantes; en total 38.** Pasa a CIEGO la que tenga ROI > 0 y z > 1 en ENTRENO y ELEGIR. Si no pasa ninguna, se acaba aquí.
## Resultado de la segunda ronda: 0 de 11 pasan; el CIEGO se queda cerrado en las 38 variantes
La más cercana, H1 femenino ≥ 4 puntos (+14,7 % n 45; +9,1 % n 87), se queda en z 0,92 en ELEGIR: por la letra no pasa y no se abre. Es la primera candidata si alguien la sigue en papel, con los coeficientes de `salida_causas2.txt`.
## Cómo usar el mapa
`mapa.csv`: una fila por liga y mercado, ordenada por F. Fiarse de las filas con F > F_azar_95, `nota` vacía y algo en `repite`; F alta con n < 400 suele ser ruido. `censo.csv`: qué ligas tienen cuota y desde qué año (estimado con muestra).
Avisos de datos: béisbol universitario trae los lados de la cuota cambiados; Westgate en el femenino es de otro partido; las copas con prórroga sin marcador por partes salen sesgadas (sin empates) y van marcadas.

# Revisión y papel (29/12/2026, escrito antes de tener ningún partido nuevo)
Repetidas las dos rondas desde `base.pkl`: salidas idénticas. El CIEGO sigue cerrado.
**A papel, regla congelada:** NCAAB femenino, total de cierre. Ventaja = −0,22 + 0,12·pista + 0,21·equipos + 0,25·árbitros + 2,51·(noviembre), con las memorias tal como las calcula `causas2.py`. Ventaja ≥ +4 → Más; ≤ −4 → Menos.
**Examen el 14/04/2027**, solo con partidos posteriores al 29/12/2026: aprueba con n ≥ 60, ROI > 0 y z > 2,13. No se cambian ni coeficientes ni corte.
