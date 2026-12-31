# Altitud entre países (idea del usuario, 31/12/2026; escrito antes de calcular nada)
**Causa.** A más de 2.000-2.500 m quien no está acostumbrado corre menos, sobre todo al final; el balón vuela más. Dentro de una liga todos conocen el campo y la casa también (estudio `../altitud/`: +0,9 %). Aquí solo cuentan partidos con visitante de OTRO PAÍS.
**Ya visto, no es prueba limpia:** Libertadores (+8,6 %, n 60) y Sudamericana (+3,5 %, n 61) al hándicap hasta 06/2025; Polymarket 2025-26 en Conmebol (42 % de victorias del local frente a 47 % del precio, n 112; solapa con el ciego: juega en contra y se cuenta). Las selecciones con cuota no se han mirado nunca.

## Definiciones
- Altura de la sede: ciudad del partido (tabla fija `alturas.py`). Altura habitual del visitante: mediana de sus sedes como local (selección o club). D = sede − habitual del visitante.
- **De llano**: habitual ≤ 1.000 m. **Acostumbrado**: habitual ≥ 1.500 m.
- Primera visita: el visitante no ha jugado a ≥ 2.500 m en los 730 días anteriores (ligas nacionales incluidas si están en la base).
- Resultado a los 90 minutos. Cuota previa real de casa (ESPN: Bet365, DraftKings, ESPN BET, Caesars…), nunca «Live». Campo neutral fuera, salvo lo descriptivo.

## A. Efecto deportivo (sin cuotas, muchos casos; no elige ninguna apuesta)
Selecciones desde 1990 (martj42/international_results, CC0). Elo propio con localía; residuo = resultado − lo que esperaba el Elo, por tramos de D (<500, 500-1.000, 1.000-1.500, 1.500-2.000, 2.000-3.000, ≥ 3.000), por país y, dentro del mismo país, sede alta contra sede baja (La Paz/Santa Cruz, Quito/Guayaquil, Bogotá/Barranquilla, Johannesburgo/Durban y El Cabo, México DF/resto). Clubes: ESPN 2003-26 en Conmebol, Concacaf y CAF. Goles por tramos de minutos (2.ª parte, 71-90), ventaja del visitante al descanso que se pierde, ida y vuelta, descanso corto, primera visita.

## B. Reglas con cuota (clubes y selecciones juntos). 21 variantes
| Regla | Condición | Apuestas |
|---|---|---|
| **R1 (principal)** | visitante de otro país, de llano, D ≥ 2.000 | gana local · hándicap local |
| R2 | lo mismo, D ≥ 3.000 | gana local · hándicap local |
| R3 | R1 y primera visita en 2 años | gana local · hándicap local |
| R4 | R1 y visitante jugó hace ≤ 3 días naturales | gana local · hándicap local |
| R5 | R1 | Más · Menos |
| R6 | R1, eliminatoria de vuelta en la altura | gana local · hándicap local |
| R7 | equipo de altura (habitual ≥ 2.000) que baja 2.000 o más a otro país | gana local · hándicap local |
| R8 | solo selecciones, visitante de llano, D ≥ 1.400 (añade Nairobi, Johannesburgo, Adís Abeba, Kigali, Windhoek…) | gana local · hándicap local |
| R9 | R1 con local NO favorito (cuota ≥ 2,00) | gana local · hándicap local |
| R10 | R1 con local favorito (cuota < 2,00) | gana local · hándicap local |
| R11 | corrección: logística de victoria con logit(prob. sin margen) + b·D, ajustada solo con ENTRENO en todos los partidos entre países; apuesta si prob × cuota > 1,03 y D ≥ 1.500 | gana local |

Fases: ENTRENO hasta 30/06/2023 · ELEGIR hasta 30/06/2025 · CIEGO desde 01/07/2025.
Pasa a ciego: ROI > 0 en las dos primeras y z conjunta ≥ 1 (son pocos casos: norma de «reglas con pocos casos»). El ciego se abre UNA vez, con todo lo que pase a la vez. R1 se abre además pase o no, porque el usuario pide la cuenta del último año; si no había pasado, su ciego es solo informativo.
**Aprueba**: ROI ciego > 0, z ≥ 2 sumando las tres fases, efecto deportivo claro en A con el mismo signo, aguanta cuota 3 % peor, corte vecino (D ≥ 1.700 y ≥ 2.300), línea medio gol peor en hándicap informativo, y sin sus 3 mejores apuestas. Si el ciego sale positivo y no llega a z 2: papel. Si no: no.
**Último año**: 1/1-31/12/2026 con 50 €.

## C. Directo (sin cuota histórica: ESTIMADO, solo sirve para papel)
En R1, con el marcador del descanso: 2.ª parte del local (goles y resultado) frente a lo que da un Poisson con la cuota previa, comparando con los mismos marcadores en partidos con D < 500. Preguntas: ¿el local que no gana al descanso remonta más?, ¿más goles del 71 al 90?

## D. Otros deportes entre países (descriptivo salvo lo que tenga cuota)
Rugby: resultados de ESPN 2008-26, Elo propio, residuo del visitante extranjero en Johannesburgo, Pretoria y Bloemfontein frente a Durban, Ciudad del Cabo y Gqeberha. Sin cuotas libres. NBA, MLB y NFL en Ciudad de México: base.pkl, Más/Menos (n muy corto). Críquet: cricsheet, Johannesburgo y Centurion frente a la costa, visitantes de fuera.
**No se puede probar**: día de llegada a la altura, edad de la plantilla (no hay plantillas de estos partidos).
