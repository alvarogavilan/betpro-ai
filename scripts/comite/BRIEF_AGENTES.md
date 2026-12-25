# Encargo común para los agentes que buscan «otra baza como el viento» (26/12/2026)

## Qué buscamos
Una **causa visible y física o humana que el mercado no cuenta**, repetible, con cuotas que se puedan jugar en Bet365 o Betfair. Las tres que funcionan:
1. **Viento NFL**: previsión ≥ 10 mph → Menos. 2. **Árbitros NCAAB**: el trío solo se conoce al empezar y su costumbre se repite → Menos (+6 %). 3. **Pista neutral NCAAB**: donde siempre se anota menos que la línea → Menos (+12,6 %, `scripts/comite/ncaab_memoria/`).
Lo común: mercado poco vigilado, dato público que casi nadie mira, efecto que se mide con «memoria» = media encogida de (resultado − línea) por categoría usando SOLO días anteriores.

## Antes de empezar
- Lee lo ya probado (no lo repitas): filas de `merc-data` en `scripts/comite/app/plan_app.html` y `scripts/comite/exploracion_8dic/RESULTADOS.md`.
- Datos ya bajados: `/home/user/datos_bh`, `/home/user/datos`, `/tmp/claude-0/s/121186258727/scratchpad` (solo lectura) y la release `biblioteca-datos` de alvarogavilan/betpro-ai (lista: `gh api "repos/alvarogavilan/betpro-ai/releases/tags/biblioteca-datos" --jq .id` y luego `.../releases/ID/assets?per_page=100&page=N`; descarga por `https://github.com/alvarogavilan/betpro-ai/releases/download/biblioteca-datos/<fichero>`).
- Lo que el contenedor no alcanza (ESPN, Open-Meteo…) se baja con un workflow de GitHub Actions que suba el fichero a esa release.

## Método obligatorio
1. Escribe `PROTOCOLO.md` en tu carpeta ANTES de mirar resultados: reglas, fases por fecha ENTRENO → ELEGIR → CIEGO, número de variantes, criterio.
2. Todo dato usado tiene que conocerse antes de apostar. Precio real pagado (nunca el precio medio ni el mejor imposible); si solo hay línea, 1,909 en EE. UU. y di que es supuesto.
3. El CIEGO se abre una vez y solo para lo que gane en las dos primeras fases (z > 1 en cada una). Nunca se ajusta nada después de verlo.
4. Aprueba: ROI > 0 y z ≥ 2,4 en ciego, n ≥ 100, mayoría de temporadas en positivo. Además tiene que aguantar: umbrales vecinos, quitar las mejores categorías, línea un punto (o cuota un 3 %) peor y ≥ 500 repartos al azar.
5. Di cuántas variantes has probado en total. Un «no» honesto vale; un «sí» inflado hace perder dinero al usuario.

## Límites
- NO toques `radar-betfair/`, los workflows que ya existen, `plan_app.html`, `RESULTADOS.md`, ramas de datos, triggers ni nada de Telegram. NO actives avisos. NO hagas PR ni merge: trabaja en tu worktree, haz commit y push a tu rama `agente-<tema>` y lo revisa el coordinador. Solo si necesitas un workflow nuevo de descarga: PR pequeño con SOLO ese fichero y su script, y merge (dos comprobaciones salen siempre en rojo y son antiguas).
- Nada de scraping de casas de apuestas (Pinnacle, Bet365, OddsPortal, BetsAPI, Betfair web) ni redes sociales; no saltarse 403/429; nada de pago ni registros; no usar copias de aussportsbetting/OddsPortal en GitHub. Nunca muestres secretos ni pongas el nombre o correo del usuario en peticiones externas. Solo los repositorios alvarogavilan/betpro-ai y lectura pública normal. Si te deniegan algo, no lo rodees: dilo.
- GitHub solo con `gh api` REST. No lances otros agentes.
- Máquina compartida con otros agentes: como mucho 1 proceso pesado a la vez y 2 GB de memoria, scripts de ~1 minuto, y borra lo que bajes si no hace falta.
- Commits en castellano, sin nombres de modelos, con este final:
  Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01PDuQGgjguRP3hQgpMQMNht

## Informe final (en castellano, corto)
Por idea: qué es, causa, n y ROI de entreno / elegir / ciego, z, variantes probadas, robustez, si se puede jugar en Bet365/Betfair y cuántas apuestas al mes. Primera línea: **APRUEBA algo: sí/no**. Rama con el código.
