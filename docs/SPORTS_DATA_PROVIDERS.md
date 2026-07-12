# Integración de proveedores reales de datos deportivos y cuotas

BetPro AI mantiene `fixture` como fuente por defecto y ejecuta toda la ingesta en `dryRun: true`. Los proveedores reales solo se consultan cuando se habilita explícitamente `source: "remote"` y `BETPRO_FEED_PROVIDER_ENABLED=true`.

## Proveedores soportados

| Provider | `BETPRO_FEED_PROVIDER` | Credenciales | Formato esperado |
| --- | --- | --- | --- |
| Genérico | `generic` o vacío | `BETPRO_FEED_PROVIDER_TOKEN` opcional | JSON canónico `{ events: [...] }` |
| The Odds API | `the-odds-api` | `BETPRO_THE_ODDS_API_KEY` | Array de eventos `/v4/sports/{sport}/odds` |
| API-Football / API-Sports | `api-football` | `BETPRO_API_FOOTBALL_KEY` | Respuesta con `response[].bookmakers[].bets[]` |

## Variables de entorno

### Comunes

- `BETPRO_FEED_PROVIDER_ENABLED=true`: activa la fuente remota. Sin esta variable, el pipeline remoto queda bloqueado con `remote_provider_not_configured`.
- `BETPRO_FEED_PROVIDER`: `generic`, `the-odds-api` o `api-football`.
- `BETPRO_FEED_TIMEOUT_MS`: timeout por petición; por defecto `3000` ms.

### Genérico

- `BETPRO_FEED_PROVIDER_URL`: endpoint HTTPS que devuelve el feed canónico.
- `BETPRO_FEED_PROVIDER_TOKEN`: token opcional enviado como `Authorization: Bearer ...`.

### The Odds API

- `BETPRO_THE_ODDS_API_KEY`: clave obligatoria.
- `BETPRO_THE_ODDS_API_URL`: endpoint opcional; por defecto se usa EPL soccer odds.
- `BETPRO_THE_ODDS_API_REGIONS`: por defecto `eu`.
- `BETPRO_THE_ODDS_API_MARKETS`: por defecto `h2h,totals`.

### API-Football

- `BETPRO_API_FOOTBALL_KEY`: clave obligatoria enviada en `x-apisports-key`.
- `BETPRO_API_FOOTBALL_URL`: endpoint completo de odds. Para pre-match usa `/odds` con filtros de API-Football que tengan cobertura real (por ejemplo `date=YYYY-MM-DD` y, si se quiere acotar, `league`/`season`/`bookmaker`/`bet`). Para cuotas en vivo usa `/odds/live?fixture=<id>`; este endpoint no acepta `date` ni filtro `bookmaker` y devuelve una cuota agregada sin casa identificable.

## Seguridad y resiliencia

- No se commitean credenciales; todas se leen de variables de entorno del Worker.
- `/api/feed/status` informa proveedor, configuración y secretos redactados (`[REDACTED]`).
- Las credenciales ausentes fallan con errores explícitos `provider_missing_env_*`.
- Errores HTTP, JSON inválido, timeouts y payloads incompatibles quedan capturados por `runFeedPickPipeline`; el resultado sigue siendo `dryRun: true`, `ok: false`, sin publicación ni apuestas.
- La normalización existente conserva validación de campos requeridos, mercados permitidos, odds decimales válidas y deduplicación. En API-Football, una respuesta vacía de `/odds?date=...` indica ausencia de cobertura pre-match para esa fecha/filtro; no debe confundirse con `/odds/live`, que requiere `fixture` y solo aplica a partidos en juego.

## Ejecución manual segura

```bash
curl -X POST https://<worker>/api/feed/run-pipeline \
  -H "X-Admin-Token: <admin>" \
  -H "Content-Type: application/json" \
  -d '{"source":"remote"}'
```

La respuesta contiene previews y picks para revisión humana. No se llama a Telegram/X ni se ejecutan apuestas automáticas.
