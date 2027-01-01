# Fútbol esport EN DIRECTO, ola 5 (1/01/2027). Escrito antes de calcular nada
**Fuentes.** Resultados 2022-26 de Battle con descanso (copia local ya bajada, infestink/esoccer-btts). Muestra pública de Hugging Face `yakk000/virtual-football-efootball-sample` (10 partidos de eFootball con cuota en directo y marcador; sept. 2026): sirve para ver CÓMO pone precio una casa, no para aprobar.
**Épocas.** ENTRENO 2022-24 · ELEGIR 2025 · CIEGO 2026 (ojo: el empate con empate al descanso ya se miró en 2026 en la ola anterior; para ese hecho 2026 es confirmación, no examen ciego).
**Cálculo de la casa simple (M0).** Goles de la 2.ª parte de cada lado = Poisson independiente con ataque × defensa de los dos jugadores, calculados solo con partidos anteriores (memoria que se va olvidando, media 60 partidos por jugador, encogida a la media de la liga). **Cálculo fino (M1).** M0 × factores por diferencia y goles al descanso, ajustados solo en ENTRENO.
**Hechos que se miden, al descanso, por marcador:** 1/X/2 final, doble oportunidad, ambos marcan, más/menos goles de la 2.ª parte (0,5 a 5,5), goles de cada lado en la 2.ª, resultado exacto de la 2.ª, 2.ª parte 1/X/2, remontada, par/impar.
**Medida.** exceso = ocurrido / calculado. Rentable en una casa que use M0 con margen del 8 % (o 10 %) si exceso × 0,92 (0,90) > 1. Pasa a CIEGO: exceso × 0,92 > 1,03 y z ≥ 1 por día en ENTRENO y ELEGIR, n ≥ 300 y ≥ 100. «Hecho firme»: en CIEGO exceso × 0,92 ≥ 1,03, z por día ≥ 2 corregida por Bonferroni y mismo signo todos los años. Control: 2.ª parte barajada entre partidos de la misma semana con el mismo total previsto parecido.
**Concentración del empate.** Solo empatados al descanso. Cortes: marcador, jugador, pareja, equipo del juego, torneo, consola, hora, mes, igualdad de fuerza, goles previstos, memoria del cruce, partido anterior entre los dos el mismo día. Para jugadores y parejas: el exceso medido en ENTRENO tiene que repetirse en ELEGIR y CIEGO (correlación y reparto en quintos).
**Precio de la casa (muestra de 10 partidos).** Con la línea de goles y el 1/2 de la propia casa se despeja su Poisson y se compara su X con el X que saldría. Si la casa ya paga menos el empate que su propio Poisson, conoce el efecto.

# Resultado intermedio y ampliación (escrita ANTES de mirar diciembre)
Hallazgo en 2022-26: el exceso de empates se repite por jugador (correlación 2025→2026 +0,79 en 38 jugadores). Como 2025→2026 ya se ha visto, el examen limpio es **diciembre de 2026** (virtuales-registro, otra fuente, otro juego y otros meses).
**Índice de empate del jugador** = (empates reales + 30·base) / (empates que da Poisson antes del saque + 30), sumando sus partidos del último año hasta el 15/07/2026. Índice del partido = media de los dos. Base = exceso medio de todos.
**Examen A (antes del saque, Battle 8 min, diciembre):** tercio alto contra tercio bajo del índice, cortes sacados de ene-jul 2026. Se cumple si alto − bajo > 0 con z por día ≥ 2. Se da probabilidad real y cuota mínima.
**Examen B:** lo mismo para Valhalla y Valkyrie con índice aprendido el 8-19/12 y medido desde el 20/12 (jugadores distintos).
**Examen C (0-0 al descanso, total de la 1.ª = 0 en diciembre):** empate final frente a Poisson, por fuente.
Sin cuota del empate nada de esto se aprueba: sale como «hecho cierto, cuota desconocida».

**Resultado A (diciembre, a ciegas): SE CUMPLE.** Tercio alto 29,6 % de empates (Poisson 16,8 %), tercio bajo 20,1 %; diferencia z 3,77. B: Valhalla no (z 0,23), Valkyrie no concluyente (0,94), Battle con jugadores nuevos sí (2,72).
**Examen D, escrito antes de mirar:** más empates obliga a más totales PARES. Mercado «total par/impar» (en las casas suele ir casi a medias, 1,85-1,91 por lado; dato a confirmar). Se mide P(par) en 2022-24, 2025, ene-jul 2026 y diciembre (todos los partidos con resultado), en todos y por tercio del índice de empate. Se cumple si en diciembre el tercio alto da P(par) con límite inferior (por día, 1 cola 95 %) > 52,6 % (cuota 1,90). También por jugador/pareja y al descanso.
**Ataque a A:** quién lo concentra (sin las 5 mejores parejas ni los 3 mejores jugadores), sin los 5 mejores días, por torneo y hora.

# RESULTADOS (1/01/2027)
- Cuota en directo: ninguna fuente válida. Única muestra pública: 10 partidos de bots (Oddin) en Hugging Face; margen 13 %, empate a 5,0-5,3 antes del saque y 3,5-3,8 en el único empatado al descanso. `SmartStake/live-odds-ticks-2026` tiene acceso con formulario y mensaje por X: no se ha pedido. `add_repo` de GitHub denegado: repositorios nuevos de esoccer sin inspeccionar por dentro (lista en sal/repos.txt), y no se buscó otra vía.
- Mapa: 619 variantes, 55 pasan a 2026, 45 siguen > margen. Barajando la 2.ª parte dentro del mes pasan 21 de media (el barajado conserva el exceso general de empates, por eso no es cero).
- EMPATE POR JUGADOR: se repite en los 18 trimestres 2022Q3-2026Q4. Examen A (diciembre) cumplido, z 3,77 con índice hasta julio; con índice móvil y cortes de 2025, 28,7 % en 603 partidos (barajado 5/1000).
- Examen B: Battle sí (2,72); Valhalla no; Valkyrie no concluyente. Examen D (par) NO se cumple en diciembre: 54,2 % en 603, límite por debajo de 52,6 %; ene-jul 2026 56 %.
- Más/Menos con cuota real de diciembre con índice alto: −9,9 % y −9,8 %. No sirve.
- Fallo a tener en cuenta: la lista de jugadores sale de sus resultados pasados; diciembre solo incluye partidos con goles por jugador recuperados (82 %).
- Congelado: indice_congelado_20270101.json y prog/examen_enero.py (600 partidos, una sola mirada). Sin cuota del empate no se aprueba ninguna apuesta.
