# Carreras a fondo — protocolo escrito ANTES de mirar resultados (22/12/2026)

**Datos.** Ficheros mensuales públicos y sin registro de Betfair Data Scientists (ANZ: caballos, trotones, galgos, ene-2020 → nov-2026), ya en
la release `biblioteca-datos`. El estudio del 15/12 solo usó el BSP; aquí se usan por primera vez las demás columnas: precio previo medio
ponderado (VWAP), mejor back/lay disponible a la hora PROGRAMADA, volúmenes, BSP y volumen de colocado, y mínimo/máximo en directo.
BSP de Reino Unido e Irlanda (promo.betfair.com, con MORNINGWAP/PPWAP): 403 en el estudio anterior → no se usa ni se busca copia.

**Fases** (las mismas fechas que el estudio anterior): ENTRENO < 17-06-2023 · ELEGIR < 10-03-2025 · CIEGO desde 10-03-2025.
Los guiones descartan el CIEGO al cargar salvo con `--ciego`, que se usa UNA vez y solo con las variantes que pasan ENTRENO y ELEGIR.

**Pasa a ciegas** si ENTRENO y ELEGIR tienen ROI > 0 con z > 1 (n ≥ 300 en cada una). **Aprueba** si en CIEGO ROI > 0, z > 1,65 y además
supera Benjamini-Hochberg al 10 % sobre TODAS las variantes probadas (las que no llegan al ciego cuentan con p = 1).
Errores agrupados por carrera. Empates en meta: se paga la fracción (1/nº de ganadores). Comisión del 5 % sobre cada apuesta ganadora;
en Australia la tasa de mercado puede ser mayor, así que se informa también al 8 %. Lay: ROI sobre la RESPONSABILIDAD (lo que se arriesga).

**Precios cogibles.** (1) BSP; (2) mejor back / mejor lay a la hora programada (mediana 39-57 s antes de la salida real);
(3) BSP de colocado; (4) en directo, orden de lay a precio fijo puesta antes de la salida: solo cuenta como casada si el mínimo cruzado en directo es
ESTRICTAMENTE inferior al precio pedido.
**Trampas vigiladas.** VWAP, mínimo y máximo previos solo se conocen del todo en la salida: valen como señal para apostar al BSP, no para apostar antes.
El mínimo en directo nunca es señal de la misma carrera, solo de carreras ANTERIORES del mismo animal.

**Familias.**
- A Movimiento del precio (acorta/alarga: precio a la hora programada frente a VWAP) y dinero desproporcionado (cuota de volumen frente a la de probabilidad); back y lay.
- B Back a la hora programada y cierre al BSP (y al revés): ¿qué perfil acorta o alarga de forma previsible en el último minuto?
- C Colocado frente a ganador: probabilidad de colocarse deducida del BSP de ganador (Harville/Henery ajustado en ENTRENO) frente al BSP de colocado.
- D Campos cortos, muchos retirados (huecos en la numeración), favorito y segundo favorito; back y lay.
- E Historial del animal: ganó la última, favorito batido, «casi gana» (cruzado muy bajo en directo y perdió), debutante, vuelta tras descanso,
  vuelta rápida, sube/baja de distancia o de clase, afinidad del galgo con el cajón; back y lay.
- F Directo: back al BSP y lay fijo en directo a una fracción del BSP, sobre todo en animales que en carreras anteriores salieron por delante.
- G Jornada: primera/última carrera (las que persiguen pérdidas), noche, fin de semana.
- H Modelo conjunto (LightGBM con el BSP como punto de partida, entrenado en ENTRENO, umbral elegido en ELEGIR).

## Enmienda escrita tras ENTRENO+ELEGIR y ANTES de abrir el CIEGO (solo endurece)
1. El historial del animal se sigue por nombre: el SELECTION_ID de Betfair cambia con el cajón (la primera pasada de la familia E no valía).
2. Se retira «lay al BSP y back en directo a k×BSP más BAJO»: no se puede hacer con una orden fija (sería un stop con deslizamiento). Se sustituye por
   back en reposo a m×BSP más ALTO. Las 12 variantes retiradas siguen contando en el total.
3. Familia I: BSP con precio límite (orden «al cierre con límite» de Betfair) frente al precio justo calculado con el libro de la hora programada.
4. **Impacto de la propia apuesta.** El BSP sale de casar los back y los lay al BSP. Con un volumen V y precio P, añadir un back de S baja el precio a
   1+(P−1)·V/(V+S); añadir un lay con responsabilidad R lo sube a P+R/V. Si se pasa del límite solo se casa la parte que cabe, al precio límite.
   Se usa S = R = 85 AUD (≈ 50 €). Para aprobar, la variante tiene que ser positiva y con z > 1,65 **con este impacto**, no solo al BSP publicado.
   Es una aproximación prudente (no cuenta las órdenes límite del libro, que dan más profundidad).
   Pasan al CIEGO solo las variantes con ROI > 0 y z > 1 en ENTRENO y en ELEGIR también con el impacto.

## Candidatas congeladas antes del CIEGO
Variantes probadas: 942 + 12 retiradas = 954. Pasan ENTRENO+ELEGIR (H y B: solo ELEGIR, porque el modelo se entrena en ENTRENO): 14.
- Caballos back en reposo a 3×BSP, BSP 3-8, rematador
- Caballos COLOCADO: lay al BSP con máximo −35%, 4-15
- Trotones back en reposo a 5×BSP, BSP 8-20, todos
- Trotones back en reposo a 5×BSP, BSP 8-20, rematador
- Trotones ganador: lay al BSP con máximo −5% bajo la hora programada, cuota 20+
- Trotones ganador: lay al BSP con máximo −10% bajo la hora programada, cuota 20+
- Trotones ganador: lay al BSP con máximo −20% bajo la hora programada, cuota 20+
- Trotones ganador: lay al BSP con máximo −35% bajo la hora programada, cuota 20+
- Trotones colocado: back si ganador dice ventaja >35%
- Trotones colocado: lay si ganador dice sobreprecio >35%
- Galgos COLOCADO: back al BSP con mínimo +20% sobre lo justo (libro de ganador), <2
- Galgos COLOCADO: back al BSP con mínimo +35% sobre lo justo (libro de ganador), <2
- Trotones modelo, lay al BSP si ventaja >1% (BSP<30)
- Trotones modelo, lay al BSP si ventaja >2% (BSP<30)
