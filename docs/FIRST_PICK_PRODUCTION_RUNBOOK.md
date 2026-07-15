# BetPro AI — Runbook del primer pick real

Estado: [~] automatización construida; pendiente de configurar el entorno protegido y ejecutar contra producción.

## Objetivo

Desplegar el `main` validado, certificar todos los providers y controles obligatorios, y ejecutar el radar live Bet365 en dry run sin publicar, apostar, pagar ni enviar mensajes.

## Reglas invariantes

- Bet365 obligatoria.
- Prematch máximo 24 horas.
- Estadísticas live obligatorias.
- Tesis deportiva obligatoria.
- Comité con vetos reales.
- Revisión humana obligatoria.
- X y Telegram desactivados.
- Pagos y apuestas automáticas desactivados.

## Workflow

Archivo: `.github/workflows/production-first-pick.yml`

Se ejecuta manualmente desde GitHub Actions y usa el entorno protegido `production`.

## Secrets de GitHub necesarios

Configurar únicamente en el entorno protegido `production`:

- `CLOUDFLARE_API_TOKEN`: token con el mínimo permiso necesario para desplegar el Worker.
- `CLOUDFLARE_ACCOUNT_ID`: identificador de la cuenta Cloudflare.
- `BETPRO_WORKER_BASE_URL`: URL HTTPS del Worker, sin ruta final.
- `BETPRO_ADMIN_TOKEN`: mismo token administrativo configurado como secret del Worker.

No versionar ninguno de estos valores.

## Ejecución

1. Abrir **Actions**.
2. Seleccionar **Production First Pick**.
3. Ejecutar primero con `run_verified_scan=false`.
4. Confirmar que el despliegue pasa tests, sintaxis, secretos, bundle y dry-run de Wrangler.
5. Confirmar que la respuesta remota contiene `ready: true` y `blockers: []`.
6. Volver a ejecutar con `run_verified_scan=true`.
7. Descargar el artefacto `betpro-first-pick-evidence-*`.
8. Revisar `verified-scan.json`.
9. Si existen candidatos, continuar con la construcción contextual de la propuesta y revisión humana.
10. No publicar nada automáticamente.

## Evidencia generada

El workflow guarda durante 30 días:

- `readiness.json`
- `verified-scan.json` cuando se solicita el radar

## Resultados posibles

### Readiness bloqueada

El job falla y conserva `readiness.json`. Corregir únicamente los bloqueos reales indicados en `blockers`.

### Readiness verde sin candidatos

El sistema está operativo, pero no existe una oportunidad que supere los controles en ese momento. Esto no es un fallo.

### Candidatos live verificados

Los candidatos siguen requiriendo tesis, contexto, comité y revisión humana. `picksReady` no equivale a publicación.

## Definición de terminado

Esta fase se marcará [x] solo cuando:

- el workflow esté fusionado;
- los secrets estén configurados;
- el despliegue real termine correctamente;
- readiness devuelva `ready: true` y `blockers: []`;
- exista evidencia guardada;
- se genere una propuesta real `PENDING_HUMAN_REVIEW` o quede documentado que no había oportunidad válida.
