# Cloudflare Cron Scheduler / Orquestador automático

BetPro AI incluye un orquestador seguro para Cloudflare Cron que ejecuta periódicamente la cadena completa de ingesta → normalización → scoring → ranking → pick sin publicar ni apostar de forma automática.

## Activación

`wrangler.toml` registra un trigger cada 15 minutos:

```toml
[triggers]
crons = ["*/15 * * * *"]
```

El evento programado del Worker arranca únicamente el orquestador seguro de feed. Ese orquestador solo ejecuta el pipeline cuando se habilita explícitamente una de estas variables del Worker:

- `BETPRO_CRON_ENABLED=true`
- `BETPRO_SCHEDULER_ENABLED=true`

Si no están presentes, el evento Cron queda auditado como `scheduler_disabled` y no dispara el pipeline. El modo seguro por defecto es dry-run; para cualquier prueba real debe mantenerse `BETPRO_CRON_DRY_RUN` sin configurar o distinto de `false`.

Los trabajos heredados con efectos externos potenciales quedan apagados por defecto en Cloudflare y requieren flags separados antes de volver a activarse:

- `BETPRO_LEGACY_CRON_ENABLED=true`: permite el `scheduled` heredado del núcleo Live.
- `BETPRO_MARKETING_CRON_ENABLED=true`: permite el brief automático de Marketing OS.
- `BETPRO_OPERATIONAL_CRON_ENABLED=true`: permite el informe operativo matinal automático.

Para la primera ejecución real en Cloudflare, deja esos tres flags sin configurar y valida primero `/api/operations/readiness/run`.

## Flujo automático

Cada tick de Cron llama a `runCronScheduler` desde el adaptador Cloudflare del Worker. El orquestador:

1. Aplica un lock en KV para evitar ejecuciones solapadas.
2. Selecciona feed remoto si `BETPRO_FEED_PROVIDER_ENABLED=true` y `BETPRO_FEED_PROVIDER_URL` está configurado; si no, usa fixtures.
3. Ejecuta `runFeedPickPipeline`, que mantiene la lógica existente de ingesta, normalización, scoring, ranking y selección de pick.
4. Calcula un snapshot canónico de eventos/cuotas para detectar eventos nuevos y cambios de cuotas.
5. Persiste estado, métricas, auditoría y fingerprint de deduplicación en KV.
6. Devuelve resultado seguro en dry-run: previews y picks quedan listos para revisión humana, sin publicación automática.

## KV keys

- `scheduler:state:v1`: último estado completo de ejecución.
- `scheduler:metrics:last:v1`: métricas resumidas del último ciclo.
- `scheduler:audit:last:v1`: último evento de auditoría.
- `scheduler:audit:<timestamp>:<random>`: historial auditable temporal.
- `scheduler:lock:v1`: lock anti-solape con TTL corto.

## Endpoints admin

Todos requieren `X-Admin-Token` válido igual que los endpoints de feed existentes.

- `GET /api/feed/scheduler/status`: estado, métricas, última auditoría, modo dry-run y flags de activación.
- `POST /api/feed/scheduler/run`: ejecución manual para validación. Body opcional: `{ "source": "fixture"|"remote", "force": true, "dryRun": true }`.

## Seguridad

- Dry-run está activado por defecto.
- No se modifica la lógica de normalización/scoring/ranking/pick; el scheduler solo integra el pipeline existente.
- No publica en Telegram/X ni activa apuestas reales.
- Deduplicación por fingerprint evita reprocesar cambios inexistentes y conserva auditoría de ejecuciones sin cambios.
