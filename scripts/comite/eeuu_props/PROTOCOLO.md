# Protocolo (escrito el 22/12/2026 antes de cruzar ningún precio con resultados)

**Precio.** Cuotas de props y mercados derivados que conserva la API pública de ESPN (`propBets`): ESPN BET (2024-25) y DraftKings (2026), con
su cuota de APERTURA y la última guardada. Se apuesta a la cuota de apertura (anterior al partido con seguridad). La «última» puede ser posterior
al inicio: solo se usa si `lastUpdated` es anterior al saque o si una prueba de contaminación la valida. NFL desde dic-2025: ESPN guarda la
línea pero no la cuota → se supone 1,87 por lado y se contrasta con el ask real de Kalshi.

**Fases.** MLB: ENTRENO 2024-25, ELEGIR abr-jun 2026, CIEGO jul-oct 2026. NHL: ENTRENO mar-2024 a jun-2025, ELEGIR 2025-26, CIEGO oct-dic 2026.
NFL: ENTRENO 2023-24 y 2024-25, ELEGIR sep-nov 2025, CIEGO dic-2025 a dic-2026. NCAAF: 2024 / 2025 / 2026.

**Regla de paso.** ENTRENO y ELEGIR con ROI > 0 y z > 1; CIEGO con ROI > 0, z > 1,65, n ≥ 80; después Benjamini-Hochberg 10 % sobre todas las
variantes evaluables. z con errores agrupados por partido. El CIEGO solo se calcula para lo que pasa ENTRENO + ELEGIR.

**Familias.** A) a ciegas por mercado × lado × tramo de cuota («el público compra Más»); B) estrellas (jugador con línea alta) → Menos;
C) modelo propio (media previa encogida del jugador × rival × sede) contra la probabilidad de apertura, ventaja ≥ 4/8/12 %;
D) tiempo y sede (temperatura, viento hacia fuera), árbitro de home (ponches), mano del lanzador; E) bajas y alineación (compañero clave ausente,
QB suplente, portero suplente); F) incoherencias (suma de totales por equipo, F5 o periodo frente al total del partido, props frente al total
del equipo); G) movimiento apertura → última. Se cuentan todas las variantes.
