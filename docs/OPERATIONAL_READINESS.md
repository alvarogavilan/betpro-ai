# BetPro AI Operational Readiness / Staging Dry-Run

Esta capa prepara la primera prueba integral controlada con datos reales de proveedor, sin publicación y sin efectos externos.

## Auditoría inicial

Ya existían y se reutilizan estas piezas:

- `src/ingestion/provider-adapters.js`: adaptadores para `generic`, `the-odds-api` y `api-football`, con secretos leídos desde entorno y estados redactados.
- `src/ingestion/provider-orchestrator.js`: selección de proveedor, salud, cuotas, frescura, fallbacks, auditoría KV y clasificación de errores.
- `src/ingestion/feed-pipeline.js`: ingestión, normalización, deduplicación, auditoría, integración con el pipeline de picks y garantías `dryRun`.
- `src/orchestration/cron-scheduler.js`: ejecución manual/programada protegida, por defecto en fixture/dry-run.
- `src/orchestration/pick-pipeline-orchestrator.js`: `orchestratePickPipeline`, pick canónico y previews de X/Telegram.
- `src/opportunities/*`: motor de oportunidades, scoring, ranking, CLV y Kelly.
- Endpoints admin existentes de feed/proveedores y publicación protegida de X.

Lo que faltaba era una operación administrativa única que ensamblara todo el recorrido, validara configuración y salud, bloqueara remoto/externos por defecto y devolviera un informe operacional completo para staging.

## Flujo integral

`POST /api/operations/readiness/run` ejecuta:

1. Validación segura de configuración.
2. Estado y salud de proveedores.
3. Selección de fuente:
   - `fixture` por defecto.
   - `remote` solo con `confirmRemote: true`.
4. Ingestión mediante el pipeline real existente.
5. Normalización y deduplicación.
6. Scoring / EV.
7. CLV y Kelly.
8. Ranking.
9. Selección de `bestPick`.
10. Generación de pick canónico.
11. Preview de X y Telegram.
12. Métricas, reason codes, blockers y auditoría KV si está disponible.

## Variables necesarias

Todas se reportan como booleanos o redactadas; nunca se devuelve el valor real.

- `BETPRO_ADMIN_TOKEN`: requerido para llamar endpoints admin.
- `BETPRO_FEED_PROVIDER_ENABLED`: habilita proveedores remotos.
- `BETPRO_FEED_PROVIDER`: proveedor preferido (`generic`, `the-odds-api`, `api-football`) o `auto`.
- `BETPRO_FEED_PROVIDER_URL`: URL para proveedor `generic`.
- `BETPRO_FEED_PROVIDER_TOKEN`: bearer opcional para `generic`.
- `BETPRO_THE_ODDS_API_KEY`: credencial para The Odds API.
- `BETPRO_API_FOOTBALL_KEY`: credencial para API-Football.
- `BETPRO_API_FOOTBALL_URL`: endpoint de API-Football.
- `LIVE_KV`: KV para auditoría y métricas. El binding queda declarado en `wrangler.toml`; antes del despliegue real hay que asociarlo a un namespace existente de Cloudflare KV (por ejemplo completando el `id`/namespace en la configuración de despliegue o heredándolo desde la configuración remota).
- `BETPRO_CRON_ENABLED`: estado del scheduler.
- Variables X/Telegram existentes: solo se detectan para advertir que están configuradas pero su uso queda suprimido en readiness.

## Uso fixture

```bash
curl -X POST https://<worker>/api/operations/readiness/run \
  -H 'x-admin-token: <BETPRO_ADMIN_TOKEN>' \
  -H 'content-type: application/json' \
  -d '{}'
```

El fixture es el comportamiento predeterminado y debe devolver `dryRun: true`. Si hay un pick válido, `ready` puede ser `true`.

## Primera prueba remota controlada

```bash
curl -X POST https://<worker>/api/operations/readiness/run \
  -H 'x-admin-token: <BETPRO_ADMIN_TOKEN>' \
  -H 'content-type: application/json' \
  -d '{"source":"remote","provider":"generic","confirmRemote":true}'
```

Sin `confirmRemote: true`, remoto queda bloqueado. Aunque se envíen parámetros como `publish`, `autopublish`, `telegramSend` o `xPublish`, la operación fuerza `dryRun: true` y no publica.

## Endpoints

- `GET /api/operations/readiness`: estado/configuración segura, protegido por admin.
- `POST /api/operations/readiness/run`: ejecución integral protegida, protegido por admin.

## Interpretación

- `ready: true`: el recorrido dry-run encontró proveedor/fuente, datos válidos, oportunidades, pick y previews sin blockers.
- `ready: false`: existe al menos un blocker. Para Cloudflare, `KV_BINDING_MISSING` es bloqueante porque la primera ejecución segura necesita auditoría persistente en `LIVE_KV`; sin ese binding el recorrido puede calcular picks, pero no se considera listo para lanzamiento.
- `warnings`: condiciones no bloqueantes, por ejemplo X/Telegram configurados pero suprimidos.
- `blockers`: condiciones que impiden considerar lista la prueba: proveedor no configurado, remoto sin confirmar, credenciales ausentes, datos vacíos/obsoletos, ninguna oportunidad válida, todos los picks bloqueados, errores de pipeline o intento de activar efectos externos.

## Garantías de seguridad

En esta fase el informe siempre contiene:

```json
{
  "externalEffects": {
    "xPublished": false,
    "telegramSent": false,
    "betPlaced": false,
    "paymentExecuted": false
  }
}
```

La operación no despliega, no publica en X, no envía Telegram, no apuesta, no ejecuta pagos y no modifica secretos.

## Checklist exacto para la primera prueba real posterior

1. Configurar `BETPRO_ADMIN_TOKEN` en el entorno real.
2. Crear/asociar un namespace Cloudflare KV al binding `LIVE_KV` declarado en `wrangler.toml`; si Cloudflare no entrega ese binding en runtime, readiness devolverá `KV_BINDING_MISSING` y `ready:false`.
3. Elegir proveedor real en `BETPRO_FEED_PROVIDER`.
4. Activar `BETPRO_FEED_PROVIDER_ENABLED=true`.
5. Configurar únicamente las credenciales necesarias del proveedor elegido.
6. Mantener sin configurar `BETPRO_LEGACY_CRON_ENABLED`, `BETPRO_MARKETING_CRON_ENABLED` y `BETPRO_OPERATIONAL_CRON_ENABLED` durante la primera validación para evitar efectos externos automáticos.
7. Verificar `GET /api/operations/readiness` con token admin.
8. Ejecutar fixture con `POST /api/operations/readiness/run` y confirmar `ready: true`.
9. Ejecutar remoto con `confirmRemote: true` y revisar `providerHealth`, `freshness`, `blockers`, `warnings`, `bestPick` y previews.
10. Confirmar que `externalEffects` sigue todo en `false`.
11. Revisar auditoría en KV: `operations:readiness:last`.
12. No activar publicación/apuestas/pagos hasta una autorización explícita en una tarea posterior.
