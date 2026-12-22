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
