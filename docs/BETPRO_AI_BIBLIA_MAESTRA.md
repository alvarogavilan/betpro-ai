# BetPro AI — Biblia Maestra viva

**Versión:** 1.0  
**Fecha:** 15/07/2026  
**Repositorio:** `alvarogavilan/betpro-ai`  
**Baseline:** PR #155 fusionado, CI #426 verde  
**Modo:** dry run, revisión humana, X/Telegram/pagos/apuestas automáticas desactivados.

## Estados

- [x] Construido, probado e integrado.
- [~] Parcial; falta producción, calibración o escala.
- [ ] Pendiente.
- [!] Bloqueado por proveedor, credencial o validación.
- [D] Diferido deliberadamente.
- [R] Requiere investigación.
- [CEO] Requiere decisión del CEO.

## Reglas invariantes

- [x] Bet365 obligatoria.
- [x] Prematch máximo 24 horas.
- [x] Estadísticas live obligatorias.
- [x] Tesis deportiva obligatoria.
- [x] Comité con vetos reales.
- [x] Revisión humana obligatoria.
- [x] Fail-closed ante evidencia incompleta.
- [x] X, Telegram, pagos y apuestas automáticas desactivados.

# 1. Norte estratégico

BetPro AI debe ser la plataforma española de inteligencia futbolística más rigurosa, explicable y diferencial. La ventaja no será publicar más picks ni prometer aciertos imposibles, sino detectar valor antes del mercado, saber no apostar, registrar cada decisión y medir CLV, calibración, yield, drawdown y estabilidad por liga, mercado y minuto.

# 2. Estado actual

## Integrado

- [x] Radar live API-Football.
- [x] Caché, rate-limit, diagnóstico y aislamiento de credenciales.
- [x] Mercados live: próximo gol, equipo que marcará, totales, BTTS, hándicap asiático, córners, tarjetas y tiros.
- [x] Bet365 live: matching exacto de fixture, mercado, selección, línea y frescura máxima de 90 segundos.
- [x] Ruta administrativa protegida para radar verificado.
- [x] Motor de combinadas de 2-4 patas con control de correlación.
- [x] Biblioteca histórica, backfill y certificación.
- [x] Presupuesto histórico diario de 25 solicitudes.
- [x] Certificación ambiental: temperatura, humedad, viento, lluvia, altitud y superficie.
- [x] Departamento de Inteligencia Contextual.
- [x] Noticias, lesiones, sanciones, alineaciones, viajes, conflictos, rumores y rivalidades.
- [x] Lista blanca de medios, deduplicación, frescura y corroboración.
- [x] Rumor débil o conflicto no corroborado = veto.
- [x] Endpoint protegido para propuestas con contexto.
- [x] Readiness v3.

## No demostrado todavía en producción

- [!] Despliegue del `main` actual.
- [!] Readiness v3 con credenciales reales.
- [!] Feed contextual real configurado y validado.
- [!] Primera ejecución remota completa.
- [!] Primera propuesta `PENDING_HUMAN_REVIEW`.
- [!] Primer pick shadow cerrado con resultado y CLV.
- [~] Biblioteca mundial cargada y certificada.
- [~] Datos ambientales adquiridos automáticamente.
- [~] Dashboard de rendimiento y calibración.

# 3. Camino mínimo al primer pick real

1. [ ] Desplegar `main` en Cloudflare.
2. [ ] Verificar LIVE_KV, BETPRO_ADMIN_TOKEN y variables reales.
3. [ ] Verificar API-Football.
4. [ ] Verificar Odds-API.io / Bet365.
5. [ ] Verificar feed contextual y allowlist.
6. [ ] Ejecutar readiness v3.
7. [ ] Resolver solo bloqueos reales.
8. [ ] Ejecutar radar live verificado.
9. [ ] Obtener cuota Bet365 fresca y exacta.
10. [ ] Construir tesis, histórico y contexto.
11. [ ] Pasar comité.
12. [ ] Revisión humana.
13. [ ] Registrar pick shadow.
14. [ ] No publicar hasta autorización CEO.

Un candidato real puede generarse el mismo día en que producción supere la readiness. No se garantiza que el comité apruebe una oportunidad concreta; un día sin pick puede ser señal de calidad.

# 4. Departamentos y escala

## CTO y plataforma
- [x] Arquitectura, PR, CI y seguridad.
- [ ] Release checklist, ADR, disaster recovery y política de proveedores.

## Data Acquisition
- [x] API-Football, Bet365/Odds-API.io y adaptador contextual.
- [~] Clima y estadios.
- [ ] Árbitros y movimiento de mercado.
- [D] Errores de casas y arbitraje.

## Data Reliability
- [x] Frescura, caché, cuota, fallo parcial e aislamiento.
- [ ] SLA por proveedor, calidad por campo, reconciliación multi-provider y alertas.

## Historical Knowledge Engine
- [x] Catálogo, backfill, memoria y certificación.
- [~] Carga real.
- [ ] Feature store y similitud avanzada.

## Live Intelligence Engine
- [x] Radar, estadísticas, mercados y confluencia.
- [ ] Impacto avanzado de sustituciones, táctica live, hazard de siguiente evento y calibración por minuto.

## Market Intelligence Engine
- [x] Bet365, línea, selección, frescura y combinadas.
- [ ] Apertura/cierre, CLV, steam, reverse line movement y consenso.
- [D] Errores de casas y arbitraje.

## Sporting Thesis
- [x] Tesis obligatoria.
- [ ] Modelos por entrenador, matchup táctico, fatiga, viaje y descanso.

## Contextual Intelligence
- [x] Noticias, lesiones, sanciones, rumores, conflictos, rivalidades y vetos.
- [~] Investigación profunda.
- [ ] Grafo jugador-entrenador-club-agente.
- [ ] Rating dinámico de periodistas.
- [ ] Motor de novedad/exclusividad.
- [ ] Detección de noticia ya descontada.
- [ ] Impacto causal táctico y de mercado.
- [ ] Cobertura multilingüe 24/7.

## Environmental Intelligence
- [x] Esquema y certificación.
- [ ] Proveedor meteorológico, geocodificación, césped, drenaje, techo y observación live.

## Committee y Risk
- [x] Vetos y revisión humana.
- [ ] Quorum, acta por pick, overrides firmados y revisión retrospectiva.

## Performance y Calibration
- [ ] CLV, Brier, curvas de calibración, yield, drawdown, intervalos de confianza y segmentación.

# 5. Biblioteca histórica

Solo se considera completa cuando exista 100% de competiciones objetivo, profundidad mínima de temporadas, 98% de partidos esperados, 95% de evidencia histórica Bet365, cero backfills pendientes y calidad por encima del umbral.

Prioridad: Tier A con grandes ligas europeas, UEFA, selecciones top, Brasil y Argentina; luego Tier B, C y D.

Cada partido debe conservar identidad, competición, estadio, clima, árbitro, entrenador, alineaciones, bajas, descanso, viaje, eventos, xG, tiros, córners, tarjetas, cuotas Bet365, apertura, cierre, resultado, CLV, tesis, comité y resultado del pick.

# 6. BetPro University

BetPro AI incorporará conocimiento legal y trazable mediante obras de dominio público, papers open access, documentación oficial, resúmenes propios y licencias adquiridas cuando proceda.

Áreas: probabilidad, Bayes, Poisson, Dixon-Coles, Monte Carlo, causalidad, calibración, Kelly, riesgo de ruina, eficiencia de mercados, favourite-longshot bias, closing line, xG, táctica, fatiga, árbitros y modelos in-play.

Cada fuente debe generar ficha bibliográfica, licencia, resumen propio, hipótesis aplicable, variables, riesgo de leakage, test reproducible, criterio de aceptación y resultado shadow. La empresa no aprende una fuente por declararla; aprende cuando queda probada e incorporada a decisiones.

# 7. Auditoría del Worker legado Smart Money Pro v8.5

El Worker legado monitoriza cuotas prematch y genera señales por movimiento porcentual y EV estimado comparando Bet365/Winamax con Pinnacle. Contiene ideas operativas útiles, pero no cumple BetPro AI porque carece de estadísticas live obligatorias, tesis, biblioteca profunda, contexto, comité y revisión humana previa.

## Ideas reutilizables

- [R] Autogestor por proveedor.
- [R] Backoff exponencial y aviso de recuperación.
- [R] Presupuesto mensual por peticiones, créditos u objetos.
- [R] Pausa automática antes de agotar cuota.
- [R] Informe diario de salud.
- [R] Radar de oportunidades cercanas al umbral.
- [R] Deduplicación temporal.
- [R] Historial consolidado con TTL.
- [R] Separación entre status y ejecución.
- [R] Registro de oportunidades rechazadas.
- [R] Movimiento frente a referencia sharp como evidencia secundaria.

## Prácticas prohibidas

- [x] No incrustar claves en código.
- [x] No exponer `/scan` sin autenticación.
- [x] No usar proxies públicos en producción.
- [x] No usar CORS abierto en endpoints admin.
- [x] No publicar desde una señal aislada de precio.
- [x] No asumir que Pinnacle es probabilidad justa sin mercado completo y sincronizado.
- [x] No usar un umbral EV universal.
- [x] No aplicar Kelly sin probabilidades calibradas.
- [x] No activar Telegram, push o X sin revisión y autorización.

## Riesgos críticos detectados

- [!] El archivo legado contiene dos claves API embebidas; deben rotarse y considerarse comprometidas.
- [!] `/scan` fuerza consumo sin autenticación.
- [!] CORS abierto permite invocación desde cualquier origen.
- [!] Los proxies públicos introducen riesgos de seguridad, manipulación y disponibilidad.

## Decisión

- [x] Conservar como referencia histórica.
- [x] No copiar arquitectura de publicación.
- [x] No reutilizar claves ni proxies.
- [~] Incorporar autogestión, presupuestos, radar, dedupe y salud mediante PR seguros e independientes.

# 8. Captación y activos de marketing

X y Telegram siguen desactivados. Antes de publicar picks se pueden preparar activos sin afirmar resultados no demostrados:

- [ ] Identidad visual definitiva.
- [ ] Landing de lista de espera.
- [ ] Formulario de potenciales usuarios.
- [ ] Manifiesto de transparencia.
- [ ] Contenido educativo sobre cuota, valor y riesgo.
- [ ] Diario público de construcción sin picks inventados.
- [ ] Biblioteca de piezas para lanzamiento.
- [ ] Protocolo de publicación manual tras autorización CEO.

No se publicarán picks ni estadísticas de rendimiento hasta tener evidencia real.

# 9. Roadmap

## Fase 1 — Primer pick real
- [ ] Despliegue.
- [ ] Readiness.
- [ ] Radar.
- [ ] Propuesta.
- [ ] Revisión humana.
- [ ] Pick shadow.

## Fase 2 — Validación
- [ ] 20 picks shadow.
- [ ] 50 picks shadow.
- [ ] CLV, yield, Brier y drawdown.

## Fase 3 — Datos a escala
- [ ] Biblioteca Tier A.
- [ ] Contexto real.
- [ ] Clima.
- [ ] Árbitros.
- [ ] Entrenadores.
- [ ] Jugadores.
- [ ] Movimiento de mercado.

## Fase 4 — Modelos élite
- [ ] Modelos por liga y mercado.
- [ ] Live hazard.
- [ ] Táctica.
- [ ] Causalidad.
- [ ] Monte Carlo.
- [ ] Dependencia de combinadas.

## Fase 5 — Publicación
- [CEO] Autorización.
- [ ] Publicación manual y auditable.
- [ ] Contenido y comunidad.

# 10. Definición de terminado

Una tarea solo se marca [x] cuando existe implementación o procedimiento, tests, CI, integración, despliegue si aplica, validación con datos reales, documentación, observabilidad, rollback y propietario.

# 11. Próxima sesión

> Continuamos BetPro AI desde la Biblia Maestra. Actúa como CTO. Verifica primero `main`, CI y despliegue. No repitas tareas [x]. Mantén todas las reglas invariantes. Continúa por Fase 1: desplegar, ejecutar readiness v3 y producir la primera propuesta real en shadow mode.
