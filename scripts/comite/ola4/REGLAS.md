# Reglas comunes de la ola 4 (1/01/2027). Léelas enteras antes de empezar
**Objetivo:** encontrar apuestas con ventaja real y repetible, como el viento de la NFL, apostables en Bet365 o Betfair desde España. Mejor con causa física o estructural observable ANTES de apostar, en mercados poco vigilados.

**No repitas.** `/home/user/ag_datos/mapa_probado.json` tiene 340 ideas ya probadas ([deporte, idea, estado, datos, conclusión]). Busca también en `/home/user/betpro-ai/scripts/comite/exploracion_8dic/RESULTADOS.md` y en los `PROTOCOLO.md` de `/home/user/betpro-ai/scripts/comite/*/`. Lo cerrado, cerrado está.

**Cómo se prueba (obligatorio)**
1. Escribe las reglas exactas en tu PROTOCOLO.md ANTES de calcular ninguna ganancia: señal, lado, cortes, número de variantes, épocas, listón.
2. Tres épocas por fecha: ENTRENO · ELEGIR · CIEGO. Pasa a CIEGO solo lo que gane en ENTRENO y ELEGIR con z ≥ 1 en las dos. El CIEGO se abre UNA vez y solo para lo que pasó. No muevas el listón después.
3. Aprueba: CIEGO ROI ≥ 3 %, n ≥ 100, z agrupada por día ≥ 2 (más alta si pasan varias variantes: Bonferroni).
4. Cuota real siempre que exista. Nada de supuestos 1,91 si hay cuota. En mercados de predicción: paga la horquilla y la comisión.
5. El tiempo, con la previsión que había la víspera (archivo GFS de S3 desde 2021), no con lo observado.
6. Lo que apruebe, intenta tumbarlo: media línea peor, cuota de cierre, sin los 5 mejores días ni los 3 mejores equipos o campos, azar barajado en el mismo mes (1.000 veces), cada año y cada casa, sin lo que ya avisan los métodos activos.
7. Trampas ya vistas: muestra elegida por algo que solo se sabe al final (volumen final, hora real de cierre, líneas que llegaron a salir); cuota en directo colada como previa; normales calculadas con el propio partido; sede equivocada. Si algo da más de +15 %, sospecha y búscale el fallo antes de contarlo.
8. Exámenes reservados que NO se abren: precios de Corea/Japón 2026 (4/11/2027), y cualquier CIEGO que un PROTOCOLO.md diga que está sin abrir o que tiene examen con fecha.

**Permisos y límites (no se saltan nunca)**
- Solo datos públicos y gratuitos. Nada de pago, registros ni cuentas. No pidas ni escribas claves.
- No recojas datos de casas de apuestas (Bet365, Betfair, Pinnacle, OddsPortal, BetsAPI, totalcorner) ni de redes sociales. No uses copias de datos de aussportsbetting ni OddsPortal, ni `biblioteca_datos/tenis/cuotas_atp_wta_2025_2026.parquet`.
- Si una web responde 403 o 429 o bloquea programas, se deja: no se busca otra vía para la misma. No uses los repositorios `Jhanee01/esoccer-battle-mcp` ni `solovee/EsoccerBot`. Si te deniegan un permiso, para eso y cuéntamelo.
- No pongas en peticiones externas el nombre, el correo ni el proyecto del usuario. Los monederos de Polymarket, anonimizados.
- **No hagas commit, push, PR, fusiones, lanzamientos de acciones de GitHub, publicaciones ni borrados fuera de tu carpeta.** No toques `/home/user/betpro-ai` (solo leer) ni otros proyectos, tareas programadas o Telegram. No crees más agentes.
- Este contenedor NO llega a ESPN, Kalshi, Polymarket ni Open-Meteo. SÍ a: GitHub (raw y descargas), `noaa-*.s3.amazonaws.com`, football-data.co.uk, huggingface.co. Si necesitas datos de fuera, deja en tu carpeta el programa de descarga y el flujo de trabajo, y dímelo: lo lanzo yo.

**Recursos compartidos:** hay varios agentes a la vez. Máximo 1 GB de disco cada uno (quedan 8 GB), 1-2 procesos, ningún comando de más de ~100 s en primer plano. Borra solo lo que hayas creado tú.

**Datos:** `/home/user/ag_datos/<nombre>/` y las publicaciones de GitHub de `alvarogavilan/betpro-ai`, etiquetas `biblioteca-datos`, `poly-operaciones`, `poly-patrones` (lista: `gh api "repos/alvarogavilan/betpro-ai/releases/469808758/assets?per_page=100&page=N"`; descarga con curl desde `https://github.com/alvarogavilan/betpro-ai/releases/download/biblioteca-datos/<archivo>`).

**Entrega:** en tu carpeta `/home/user/ag_datos/ola4/<tu nombre>/`: PROTOCOLO.md (reglas, resultados y fallos encontrados), programas y salidas. Informe final corto, en español y con cifras: qué probaste (cuántas variantes), qué aprueba de verdad, qué queda en papel con regla congelada y cuándo se podría examinar, qué se cierra, y qué datos faltan. Si nada aprueba, dilo claro: vale más un «no» limpio que una ganancia dudosa.
