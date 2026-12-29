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
