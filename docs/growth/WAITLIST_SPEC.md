# BetPro AI — Waitlist Specification

Estado: [ ] pendiente de implementación. Este documento define el mínimo viable de captación sin activar pagos, Telegram, X automático ni apuestas.

## Objetivo

Captar potenciales usuarios interesados en el lanzamiento de BetPro AI y medir demanda real antes de abrir el producto.

## Campos mínimos

- Email.
- Consentimiento explícito.
- Fuente de adquisición.
- Fecha y hora.
- País opcional.
- Interés principal opcional: live, prematch, estadísticas, aprendizaje.

No solicitar datos bancarios, documento de identidad, historial de apuestas ni información sensible.

## Estados

- PENDING_CONFIRMATION.
- CONFIRMED.
- UNSUBSCRIBED.
- BLOCKED.

## Seguridad y privacidad

- Doble confirmación recomendada.
- Rate limit.
- Honeypot o protección anti-bot.
- Política de privacidad visible.
- Baja sencilla.
- Exportación y eliminación.
- Cifrado en tránsito.
- No compartir datos con terceros sin consentimiento.

## Métricas

- Visitas.
- Altas iniciadas.
- Confirmaciones.
- Conversión.
- Fuente.
- Bajas.
- Usuarios activos tras lanzamiento.

## Definition of Done

- Landing desplegada.
- Formulario protegido.
- Persistencia configurada.
- Consentimiento registrado.
- Confirmación y baja probadas.
- Analítica validada.
- Sin activación de pagos ni publicaciones.
