# Viento y frío sumados, y las dos líneas juntas (1/01/2027, escrito ANTES de calcular ninguna ganancia)
## A. Béisbol universitario: suma de viento en contra y frío raros → Menos
Causa: las dos cosas frenan la pelota. Hoy solo se avisa si una sola llega a su corte (viento ≤ −10 mph o frío ≤ −7,8 °C sobre lo normal). Días con las dos a medias se quedan fuera.
Datos: los 119 campos orientados, previsión GFS de la víspera, línea de apertura, 1,87 (y cuota real de apertura aparte).
Índice S = viento raro / 10 + temperatura rara / 7,8 °C. **A1: S ≤ −1 y ninguna regla activa se cumple → Menos.** A2, lo mismo exigiendo que las dos resten (viento ≤ −3 y frío ≤ −2,3 °C). Dos variantes, cortes copiados de las reglas activas, sin ajustar.
Fases por temporada (los días no se mezclan): ENTRENO 2024 · ELEGIR 2025 · CIEGO 2026. Al ciego solo con ROI > 0 y z por día > 1 en las dos.
Aprueba: ciego ROI ≥ 5 % y z por día ≥ 1,65, total n ≥ 100 y z ≥ 2,5, y media carrera peor en positivo. Si no llega: papel o no.
Aviso: el tramo de 5 a 7,8 °C ya se miró (+9,3 %) y los cortes vecinos del viento también; no es un ciego del todo limpio y se dirá.
A3, solo descriptivo: dentro de las apuestas activas, si más S (en negativo) gana más. Sirve para saber en cuáles hay más confianza; no cambia importes por sí solo.
## B. Las dos líneas juntas en baloncesto y fútbol americano
Débil D = (total − |hándicap|)/2 y favorito F = (total + |hándicap|)/2. **B1: D en el 5 % más bajo → Más. B2: F en el 5 % más alto → Menos** (el que gana de paliza quita a los titulares y corre el reloj).
Ligas: NFL, NCAAF (solo B2, la B1 ya está activa), NBA, WNBA, NCAAB y NCAAB femenino. 11 variantes. Corte: percentil de ENTRENO de cada liga. Fases por fecha 50/25/25. Cuota real si está entre 1,6 y 2,3; si no, 1,909.
Al ciego con ROI > 0 y z por día > 1 en las dos primeras. Aprueba: ciego ROI > 0, z ≥ 2, n ≥ 100.
Por azar pasarían el primer filtro 0,3 de 11.

## Primera pasada
A1 +26,5 % (n 102, z 3,06) y +31,9 % (n 78, z 3,17); A2 +21,8 % y +24,7 %: pasan las dos. B: solo pasa NCAAF B1, que es la regla ya activa con otro corte.
**Salió al revés:** B2 (Menos con favorito muy alto) pierde mucho en NCAAF (−19,5 / −16,3 %) y en NCAAB femenino (−12,1 / −25,7 %). Idea nueva nacida de estos datos, escrita ANTES de mirar sus números y con el ciego cerrado:
**C1. NCAAB femenino, F ≥ 81,3 → Más. C2. NCAAF, F ≥ 47,2 y D > 7 (sin la regla activa) → Más.** Mismo filtro (z > 1 en las dos) y mismo listón en el ciego. Causa posible: la línea no sube lo bastante cuando hay un equipo muy superior.
Antes del ciego hay que descartar que el hándicap guardado sea del directo o de después del partido: su error tiene que ser parecido al de los demás partidos, y la línea de otra casa o de apertura tiene que dar lo mismo.

## Resultado del ciego de A (abierto una vez) e intentos de tumbarla, escritos antes de calcularlos
A1 2026: +19,6 % (n 54, z 1,90, 64,2 %). Total +26,7 % (n 234, z 4,71); media carrera peor +19,2 %. Cumple el listón.
Para ir con dinero debe aguantar además: (1) cuota real de apertura en positivo con z ≥ 1,65; (2) una carrera peor en positivo; (3) viento girado 90, −90 y 180 grados: la verdadera supera a las tres; (4) el mismo día en campos sin la señal, Menos ≈ 0; (5) días en los que no hubo ninguna apuesta activa: ROI > 0; (6) sin los 3 mejores campos ni los 3 mejores días, z ≥ 1,65; (7) línea más baja entre casas en positivo.

## Resultado final (1/01/2027)
**A1 aprueba y pasa a dinero (50 €) desde febrero.** Los siete intentos: cuota real +26,3 % (z 4,63); una carrera peor +9,6 %; girado 90/−90/180, sin las verdaderas, +15,8 / +2,4 / +5,5 %; orientaciones barajadas +13,3 % de media, igualan 0,3 %; mismos días en otros campos −5,4 % (n 1.596); días sin activas +19,4 % (n 47); sin 3 campos ni 3 días +19,6 % (z 3,24); línea más baja +19,5 %.
**Con las normales del motor (todos los años juntos) +17,8 %, n 239, z 3,23, 63,0 %:** coinciden 204 apuestas; las que cambian están en el borde. Es la cifra que se usa en las cuentas; la prudente, +4,5 %.
Flojo: mayo +2,0 % (n 67); los días se solapan con los de las reglas activas; la franja −1 a −0,7 da +10,3 % (z 1,81) y no se usa.
A3: entre las activas, S ≤ −2 da entre +31 y +45 % (n 118) y S > −1, +13 %. Indicio para subir importe; se decide con los resultados reales de marzo.
B: 0 aprueban. C1 −1,8 / +12,6 % y C2 +1,1 / −17,5 %: no pasan; sus ciegos siguen cerrados.
Motor: BEISBOL_SUMA en `beisbol-tiempo.mjs`; parada con n ≥ 40 y rendimiento a la cuota mínima < −10 %.
