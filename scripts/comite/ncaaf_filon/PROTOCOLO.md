# Fútbol americano universitario: ¿hay otra baza como el viento? (26/12/2026; escrito antes de calcular ningún resultado)
**Datos.** Líneas de cierre de cfbfastR-data 2006-2025 (mediana de las casas) y ESPN «core» para 2026; resultado, sede, césped y estadísticas de ESPN; tiempo de NASA POWER (medido) y Open-Meteo (previsto). Cuota supuesta 1,909 (−110) salvo que se diga otra cosa; en la robustez, línea y cuota de UNA casa concreta.
**Árbitros.** ESPN no da el cuerpo arbitral del universitario en ninguna temporada (sondeo del 26/12: 0 de 34) y no hay otra fuente gratis y permitida. Lo más parecido: la conferencia del local, que es la que nombra el cuerpo arbitral.
**Fases por temporada.** ENTRENO 2006-2015 · ELEGIR 2016-2019 · CIEGO 2020-2026. Para lo que solo exista desde 2022 (líneas de FCS): ENTRENO 2021-23 · ELEGIR 2024 · CIEGO 2025-26 (ESPN trae líneas de FCS desde 2021).
**Filtro.** Al ciego solo pasa lo que tenga n ≥ 40 y z > 1 en las dos primeras fases. Aprueba con ROI > 0 y z ≥ 2,4 en ciego, n ≥ 100 y mayoría de temporadas en positivo; después umbrales vecinos, quitar las 3 mejores categorías, línea un punto peor y 500 repartos al azar.
**Partidos.** Terminados, con línea de total 25-95; z de memoria = puntos − línea, recortada a ±40; hándicap: margen del local + línea del local, recortado a ±40.

## Bloque A: memoria (media encogida S/(n+K) de días anteriores; vida media 2 años o sin olvido; K 5 o 20; dos lados; 10 % extremo de la fase anterior)
Total: estadio · sede neutral · local en su estadio · local en la temporada · visitante en la temporada · pareja · conferencia del local (cuerpo arbitral) · conferencia del local en la temporada · estado · hora local · tipo de césped × estado.
Hándicap: estadio (lado local) · visitante fuera de casa · conferencia del local contra visitante de otra conferencia.
«En la temporada» y «sede neutral» usan los mismos parámetros. Percentil del corte: el de la fase anterior.

## Bloque B: reglas físicas y humanas (una por línea, umbrales fijados aquí; cada una en los dos lados, Menos y Más, o los dos lados del hándicap)
1. Viento ≥ 10/15 mph y los dos equipos corren poco/mucho (pase esperado de los dos ≥ 55 % o ≤ 45 % de jugadas, media de días anteriores de la temporada).
2. Ráfagas ≥ 25/30/35 mph; ráfaga ≥ 15 mph por encima del viento.
3. Calor húmedo: punto de rocío ≥ 21/23 °C y temperatura ≥ 27/30 °C.
4. Bowls (postemporada sin eliminatoria): total; línea de total que sube/baja; favorito ≥ 7; entrenador nuevo no se conoce en los datos (no se prueba).
5. Altitud ≥ 1.300 m con visitante de < 500 m: total y hándicap; total de 1.ª mitad no hay línea.
6. Césped: visitante que juega en casa en artificial y viene a natural, y al revés: total y hándicap.
7. Triple opción con el reloj de 2023: academias y total, solo desde 2023; y dos equipos que corren ≥ 60 %.
8. Regla del reloj de 2023: semanas 1-4 de 2023 (n pequeño, solo descriptivo) → si la línea tardó en bajar, el patrón valdría para el próximo cambio de regla.
9. FCS contra FBS: total y hándicap; FCS contra FCS: total y hándicap (fases de FCS).
10. Desacuerdo entre casas (máximo − mínimo del total ≥ 2/3): hacia la casa más baja o más alta (línea floja), pagando la línea peor.
11. Ritmo: los dos equipos con muchas/pocas jugadas por partido (10 % extremo de días anteriores).
12. Suerte de campo corto: puntos por yarda de los dos equipos muy por encima/debajo de lo normal en sus partidos anteriores (≥ 3 partidos): el marcador reciente engaña → Menos / Más.
13. Pérdidas de balón: diferencia media por partido extrema (suerte) → contra el equipo afortunado al hándicap.
14. Público: estadio a < 50 % de lo habitual no se conoce antes; no se prueba.
15. Partido con viaje de ≥ 2/3 husos y saque a mediodía local (visitante del oeste): hándicap y total.
16. Descanso corto de los dos (≤ 6 días) y semana de descanso de los dos (≥ 12): total.
17. Frío para equipo de casa cálida: temperatura ≤ 5 °C y visitante de latitud < 33: hándicap y total.
18. Prórroga del partido anterior: total del siguiente.
Ya probado antes y NO se repite: viento, lluvia, frío y calor solos; academias solas; altitud por lista de equipos; descanso; entre semana; grandes favoritos; totales extremos; bowls a secas; semana 0-1; hora; Kalshi por partes; teasers.

## Precisiones añadidas el 26/12 antes de calcular nada
- Los bloques A y B (menos la regla 9) usan solo partidos entre dos equipos FBS. División de cada equipo y temporada: calendario de cfbfastR-data; 2026 hereda la de 2025.
- La memoria también se prueba en FCS (los dos equipos FCS) con sus fases: solo «conferencia del local», «local en la temporada» y «visitante en la temporada».
- Lo que use la línea de apertura (solo 2023-26) no puede pasar las tres fases con muestra: no se prueba.
- Desde 2021 hay línea y cuota reales de DraftKings/ESPN BET (cierre): se usan para medir el precio real de lo que llegue al ciego.
- La temperatura y el punto de rocío del ciego son medidos, no previstos: a su favor; si algo aprueba por ahí hay que repetirlo con previsión.

## Cambio en el tiempo (26/12, sin haber visto más que las ráfagas de 2015)
La NASA se quedaba colgada. El tiempo sale solo de Open-Meteo (reanálisis hasta 2021, previsión guardada desde 2022, que es como se apostaría), una petición por partido y sin pasar su límite diario. Para las reglas 1, 2, 3 y 17: ENTRENO 2012-2015, ELEGIR 2016-2019, CIEGO 2022-2025 (2020-21 y 2026 solo si algo llega al ciego). Los umbrales no cambian.

## Resultado hasta aquí (26/12) y lo que falta, escrito antes de mirarlo
- Bloque A: 116 variantes, pasan 2 (la misma idea: local de conferencia con costumbre de cubrir contra otras conferencias) y **fallan a ciegas** (−3,5 % y +0,4 %).
- Bloque B: 134 variantes, pasa 1: **ráfagas ≥ 30 mph → Menos** (+7,2 % n 172, +9,8 % n 193); en 2022-25, con previsión, +6,3 % pero n 53 (z 0,49). Muestra insuficiente.
- Se completa el ciego como estaba escrito: 2020 y 2021 (reanálisis) y 2026 (previsión). Confirmación aparte, un solo intento: 2010 y 2011, sin mirar hasta ahora. Regla fija: ráfaga a la hora del saque ≥ 30 mph, aire libre, dos equipos FBS, Menos. El listón no cambia (z ≥ 2,4 y n ≥ 100 en ciego).
- Robustez que se mirará: 25-28-32-35, un punto peor de línea, precio real de DraftKings/ESPN BET, y frente al azar.

## Examen de las ráfagas (26/12, 22:05 UTC): NO aprueba, pero es la pista más seria
Ráfaga ≥ 30 mph → Menos: ciego 2020-26 +9,8 % (n 107, **z 1,07**, pedía 2,4); confirmación 2010-11 +15,4 % (n 101, z 1,67). Todo 2010-26: n 573, 57,7 %, +10,0 %, z 2,55 (por día 2,18), 15 de 17 temporadas positivas. Con un punto peor de línea +5,8 %; con dos, +0,8 %. El viento sin ráfaga fuerte no gana (≥ 10 mph y ráfaga < 30: −0,6 %, n 1.969).

## Segunda confirmación, un solo intento (escrita antes de bajar los datos)
Misma regla sin tocar (≥ 30 mph a la hora del saque, aire libre, Menos a la línea mediana, 1,909) en partidos que nadie ha mirado con ráfagas: **FBS 2006-2009** (reanálisis) y **partidos con un equipo FCS 2021-2026** (2021 reanálisis, desde 2022 previsión).
- Confirma si, todo junto, ROI > 0 y z ≥ 1,65 con n ≥ 100. Se da también cada parte por separado.
- Pase lo que pase, el listón original (z ≥ 2,4 en ciego) no se ha cumplido: con confirmación queda recomendada para PAPEL con regla congelada; sin ella, se descarta.

## Segunda confirmación (29/12): confirma por los pelos; sigue sin aprobar
FBS 2006-09 +12,2 % (n 97, z 1,27); con equipo FCS 2021-26 +9,3 % (n 124, z 1,09); juntos **+10,6 %, n 221, z 1,66** (pedía 1,65). Umbrales vecinos: ≥ 28 solo +1,6 %, ≥ 32 +15,3 %. El listón original (z ≥ 2,4 en ciego) no se cumplió: **solo papel, regla congelada**. Resumen conjunto en salida/rafagas_resumen.txt.

## Revisión aparte con la previsión de la víspera (escrita el 29/12 ANTES de ver resultados)
Todos los partidos al aire libre con línea de total, de agosto de 2021 a diciembre de 2026 (FBS y con equipo FCS). Previsión GFS de las 12 UTC del día anterior, ráfaga en superficie a la hora del saque, en las coordenadas de la sede (quitando sedes cuyo estado no coincide con el que da ESPN).
- **Principal:** el umbral de GFS que elige el mismo número de partidos que Open-Meteo ≥ 30 mph en los partidos con ambos datos (se fija sin mirar puntos). Menos a la línea mediana, 1,909.
- Informativo: GFS ≥ 30 fijo; las que coinciden y las que no; medio punto y un punto peor; cuota real.
- **Pasa a dinero** solo si la principal da ROI > 0 con z ≥ 2 y n ≥ 100, y sigue en positivo con un punto peor. Si no, papel.

### Resultado (29/12): NO pasa; papel
Principal (GFS víspera ≥ 30,8 mph): n 210, 55,1 %, +5,1 %, z 0,78; con medio punto peor +1,9 %, con uno −0,9 %; cuota real +3,1 % (n 209). Sin 2025 no gana. Con el tiempo guardado de Open-Meteo, los mismos partidos daban +9,6 %: casi la mitad de la ventaja venía de una previsión más fresca que la que se ve al apostar.
Solo para vigilar (elegido después de mirar, no vale como prueba): víspera ≥ 35 mph +19,1 % (n 97, z 2,04), unas 16 por temporada. Regla congelada para papel desde agosto de 2027: víspera ≥ 30,8 y, aparte, ≥ 35.
Sedes: las 204 con ráfaga ≥ 30 comprobadas contra el estado de ESPN, sin fallos.
