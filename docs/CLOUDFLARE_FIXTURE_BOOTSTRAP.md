# Cloudflare fixture bootstrap operativo seguro

Esta guía prepara la primera ejecución operativa en Cloudflare en modo **fixture/dry-run**. No conecta APIs deportivas de pago, no despliega desde esta documentación y no modifica secretos.

## Objetivo

Validar que el Worker puede ejecutar la ruta completa:

`fixture → normalización → deduplicación → scoring → CLV/Kelly → ranking → bestPick → previews`

La ejecución es deliberadamente segura:

- `dryRun=true` siempre.
- Fuente predeterminada y obligatoria: `fixture`.
- Proveedores remotos prohibidos en `/api/operations/bootstrap-fixture`.
- Publicación en X deshabilitada.
- Envío a Telegram deshabilitado.
- Apuestas reales deshabilitadas.
- Pagos deshabilitados.
- Sin escritura ni rotación de secretos.

## Configuración que debes revisar en Cloudflare después de fusionar el PR

1. Entra en **Cloudflare Dashboard → Workers & Pages → betpro-ai-os-dev**.
2. Confirma que el Worker usa Node compatible con el proyecto:
   - `package.json` requiere Node `>=22.0.0` para CI y desarrollo.
   - El Worker mantiene `compatibility_date = "2026-07-09"`.
3. Configura o confirma el binding KV:
   - Binding esperado: `LIVE_KV`.
   - Si no existe, el bootstrap seguirá funcionando, pero la auditoría será volátil y la respuesta incluirá `KV_UNAVAILABLE_AUDIT_VOLATILE`.
4. Configura el secreto administrativo si todavía no existe:
   - Nombre: `BETPRO_ADMIN_TOKEN`.
   - No pegues el valor en código ni documentación.
   - El endpoint solo informa `present: true` y `value: "[REDACTED]"`.
5. No configures todavía proveedores deportivos de pago para esta fase.
6. No actives publicación automática en X ni Telegram para esta fase.
7. No actives apuestas ni pagos automáticos.

## Endpoints de bootstrap

Todos requieren cabecera administrativa:

```bash
x-admin-token: <BETPRO_ADMIN_TOKEN>
```

### Estado seguro

```bash
curl -sS \
  -H "x-admin-token: $BETPRO_ADMIN_TOKEN" \
  https://<tu-worker>/api/operations/bootstrap-status
```

Comprueba:

- `configuration.liveKv.available`.
- `configuration.adminToken.present`.
- `scheduler`.
- `feed`.
- `providerOrchestrator.remoteProvidersAllowed: false`.
- `readinessService`.
- `routes.missing: []`.
- `externalEffects` todo en `false`.

### Ejecución fixture completa

```bash
curl -sS \
  -X POST \
  -H "content-type: application/json" \
  -H "x-admin-token: $BETPRO_ADMIN_TOKEN" \
  -d '{"dryRun":true}' \
  https://<tu-worker>/api/operations/bootstrap-fixture
```

La respuesta debe incluir:

- `dryRun: true`.
- `execution.source: "fixture"`.
- Todas las fases de `execution.stages` activadas.
- `bestPick` cuando el fixture válido contiene oportunidades.
- `previews.x` y `previews.telegram` generados como borradores.
- `externalEffects.xPublished: false`.
- `externalEffects.telegramSent: false`.
- `externalEffects.betPlaced: false`.
- `externalEffects.paymentExecuted: false`.
- `audit.kvWritten: true` si `LIVE_KV` está disponible.

## Casos de diagnóstico fixture

El endpoint acepta variantes solo para diagnóstico local/operativo seguro:

```json
{"fixtureVariant":"empty"}
{"fixtureVariant":"blocked"}
{"fixtureVariant":"dedupe"}
```

Estas variantes validan ausencia de oportunidades, bloqueo de oportunidades y deduplicación sin llamar a proveedores remotos.

## Señales de éxito antes de avanzar

Puedes considerar completada esta fase cuando:

- `/api/operations/bootstrap-status` responde `200` con token correcto.
- `/api/operations/bootstrap-fixture` responde serializable en JSON.
- `routes.missing` está vacío.
- No aparece ningún secreto en la respuesta.
- `externalEffects` está completamente en `false`.
- Hay auditoría persistente en `LIVE_KV` o warning explícito si el KV no está configurado.

## Qué no hacer todavía

- No conectar The Odds API, API-Football u otro proveedor remoto de pago.
- No desplegar manualmente desde esta guía.
- No cambiar secretos desde código.
- No activar publicación en X.
- No enviar Telegram.
- No activar apuestas reales.
- No activar pagos.
