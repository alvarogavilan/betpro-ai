# BetPro AI - Biblia Maestra

**Version:** 1.0 viva  
**Fecha de corte:** 15-07-2026  
**Repositorio:** `alvarogavilan/betpro-ai`  
**Rama:** `main`  
**Baseline:** PR #155 fusionado, CI #426 verde, commit `564751745366baf9993c6488db79681b7dd02bf0`.

Esta es la fuente de continuidad estrategica y operativa. El repositorio sigue siendo la fuente de verdad tecnica. Cada PR que cambie arquitectura, datos, seguridad, departamentos o roadmap debe actualizar este archivo.

## Estados

- [x] construido, probado e integrado.
- [~] parcial: falta produccion, calibracion o escala.
- [ ] pendiente.
- [!] bloqueado por credencial, proveedor, produccion o decision.
- [D] diferido deliberadamente.
- [R] requiere investigacion.
- [CEO] requiere decision del CEO.

## 1. Vision

BetPro AI debe convertirse en la aplicacion de inteligencia futbolistica y seleccion de apuestas mas rigurosa, transparente y diferencial del mercado nacional. La ventaja debe combinar datos live, Bet365, historico, probabilidades calibradas, tactica, noticias, entorno, mercado, vetos y revision humana.

Ser numero 1 no significa publicar mas picks: significa detectar valor antes, saber no apostar, obtener CLV positivo, explicar cada decision, medir errores y mantener trazabilidad completa.

## 2. Reglas invariantes

- [x] Bet365 obligatoria.
- [x] Prematch maximo 24 horas.
- [x] Estadisticas live obligatorias.
- [x] Tesis deportiva obligatoria.
- [x] Comite con vetos reales.
- [x] Revision humana obligatoria.
- [x] Telegram desactivado.
- [x] X desactivado hasta autorizacion.
- [x] Pagos desactivados.
- [x] Apuestas automaticas desactivadas.
- [x] Fail-closed: ante duda, no hay pick.
- [x] Nada se declara operativo solo porque el codigo exista.

## 3. Estado actual

### Integrado

- [x] Radar live con API-Football.
- [x] Cache, quota, diagnostico y degradacion controlada.
- [x] Mercados live: proximo gol, equipo que marca, totales, BTTS, handicap asiatico, corners, tarjetas y tiros.
- [x] Normalizacion Bet365 live con frescura, mercado, seleccion y linea exactos.
- [x] Descubrimiento automatico de eventos Bet365 y matching exacto con API-Football.
- [x] Ruta protegida de radar verificado.
- [x] Motor de combinadas de 2 a 4 patas con correlacion y edge.
- [x] Certificacion de biblioteca historica.
- [x] Presupuesto historico diario de 25 solicitudes.
- [x] Certificacion de temperatura, humedad, viento, lluvia, altitud y superficie.
- [x] Departamento de Inteligencia Contextual.
- [x] Adquisicion contextual con allowlist, deduplicacion y timeout.
- [x] Rumores debiles y conflictos sin corroborar generan veto.
- [x] Endpoint para construir propuestas con contexto.
- [x] Readiness v3.
- [x] Revision humana y ausencia de efectos externos.

### No demostrado aun en produccion

- [!] Despliegue del `main` actual.
- [!] Readiness v3 con credenciales reales.
- [!] Feed contextual real configurado.
- [!] Primer radar live real tras el despliegue.
- [!] Primera propuesta `PENDING_HUMAN_REVIEW`.
- [!] Primer pick shadow cerrado con resultado y CLV.
- [~] Biblioteca mundial cargada y certificada.
- [~] Datos ambientales adquiridos automaticamente.
- [~] Dashboard de rendimiento y calibracion.

## 4. Camino al primer pick real

1. [ ] Desplegar `main` en Cloudflare.
2. [ ] Verificar `LIVE_KV`, `BETPRO_ADMIN_TOKEN`, API-Football, Odds-API.io/Bet365 y feed contextual.
3. [ ] Ejecutar readiness v3.
4. [ ] Corregir exclusivamente los bloqueos reales.
5. [ ] Ejecutar radar live verificado.
6. [ ] Obtener cuota Bet365 fresca y exacta.
7. [ ] Construir tesis, historico y contexto.
8. [ ] Pasar comite.
9. [ ] Revision humana.
10. [ ] Registrar pick shadow; no publicar.

El primer candidato real puede generarse el mismo dia que produccion supere readiness. No se garantiza que el comite apruebe uno: un dia sin pick puede ser una señal de calidad.

## 5. Departamentos

### Direccion
- [x] CEO: prioridades y autorizacion de publicacion.
- [x] CTO: arquitectura, PR, CI y seguridad.
- [ ] ADR, release checklist, continuidad y disaster recovery.

### Data Acquisition
- [x] API-Football.
- [x] Bet365 via Odds-API.io.
- [x] Feed contextual generico.
- [~] Clima y estadios.
- [ ] Arbitros, lesiones oficiales, exchange y movimientos.
- [D] Arbitraje y errores de casas.

### Data Reliability
- [x] Frescura, cache, quota, fallo parcial y aislamiento de credenciales.
- [ ] SLA, quality score por campo, reconciliacion y alertas.

### Historical Knowledge Engine
- [x] Catalogo, backfill y certificacion.
- [~] Carga real.
- [ ] Feature store, embeddings y similitud avanzada.

### Live Intelligence Engine
- [x] Radar, confluencia y mercados ampliados.
- [ ] Cambios tacticos, sustituciones, estado latente y hazard de proximo evento.

### Market Intelligence Engine
- [x] Bet365, lineas, frescura y combinadas.
- [ ] Movimiento de linea, CLV, consenso y microestructura.
- [D] Errores de casas, surebets y arbitraje.

### Sporting Thesis
- [x] Tesis obligatoria.
- [ ] Base tactica, modelos por entrenador y deteccion live de sistema.

### Contextual Intelligence Department
- [x] Noticias, lesiones, sanciones, alineaciones, viajes, conflictos, rumores y rivalidades.
- [x] Allowlist y corroboracion.
- [~] Investigacion profunda.
- [ ] Grafo jugador-entrenador-club-agente.
- [ ] Rating dinamico de periodistas.
- [ ] Motor de novedad y noticia ya descontada.
- [ ] Impacto causal sobre alineacion, tactica, minutos y mercado.
- [ ] Cobertura multilingue y operacion 24/7.

### Environmental Intelligence
- [x] Campos y certificacion.
- [ ] Proveedor meteorologico, estadio, cesped, techo, drenaje y observacion live.

### Committee and Risk
- [x] Vetos y human review.
- [ ] Quorum, acta, overrides firmados y revision retrospectiva.

### Performance and Calibration
- [~] Base parcial.
- [ ] CLV, Brier, log loss, reliability curves, yield, drawdown y segmentacion.

## 6. Departamento de Noticias e Investigacion

### Mision
Adelantarse al mercado con informacion reciente y causalmente relevante sin convertir rumores en hechos.

### Tiers de fuente
1. Oficial: clubes, federaciones, ligas, partes medicos, sanciones y alineaciones.
2. Agencias.
3. Medios de referencia.
4. Periodistas especializados con historial medido.
5. Fuentes locales que exigen corroboracion.
6. Social/rumor: solo riesgo; nunca evidencia positiva.

### Nivel elite pendiente
- [ ] Recolector oficial multi-fuente.
- [ ] Extraccion de entidades.
- [ ] Grafo de relaciones.
- [ ] Scoring de exclusividad, novedad y fiabilidad.
- [ ] Deteccion de informacion ya incorporada a la cuota.
- [ ] Analisis de ruedas de prensa y declaraciones.
- [ ] Auditoria posterior de cada fuente.

Rivalidades, agravios historicos, jugador contra exequipo o conflictos personales solo modifican contexto. Nunca aprueban un pick por si solos.

## 7. Biblioteca historica

### Certificacion
- [ ] 100% de competiciones objetivo procesadas.
- [ ] Profundidad minima de temporadas.
- [ ] 98% de partidos esperados almacenados.
- [ ] 95% con evidencia Bet365 historica.
- [ ] Cero backfills pendientes.
- [ ] Backfill realmente ejecutado.

### Prioridad
- Tier A: grandes ligas europeas, UEFA, Mundial, Eurocopa, grandes selecciones, Brasil y Argentina.
- Tier B: segundas divisiones relevantes, Portugal, Paises Bajos, Belgica, Turquia, Mexico, MLS, Japon, Corea y principales ligas sudamericanas.
- Tier C: ligas con liquidez media y datos fiables.
- Tier D: amistosos, juveniles, reservas y datos pobres.

### Conocimiento por partido
Identidad, competicion, estadio, clima, arbitro, entrenadores, alineaciones, bajas, descanso, viaje, stats, cronologia, cuotas Bet365, apertura, cierre, CLV, tesis, decision y resultado.

## 8. Corpus de conocimiento

BetPro AI no copiara libros protegidos ni almacenara contenido sin licencia. Solo incorporara dominio publico, papers open access, documentacion oficial, resumenes propios, conceptos y formulas, o licencias adquiridas.

Cada fuente debe producir: ficha, licencia, resumen original, hipotesis, variables, riesgo de leakage, test, criterio de aceptacion, impacto en comite y resultado shadow.

Areas: probabilidad, Bayes, Poisson, supervivencia, Monte Carlo, bootstrap, causalidad, overround, favourite-longshot bias, Kelly, market efficiency, CLV, xG, expected threat, pressing, fatiga, home advantage, viajes y arbitros.

Investigacion inicial: Dixon-Coles, Poisson bivariado, impacto de rojas, modelos de siguiente gol, eficiencia de cuotas, calibracion de probabilidades y modelos live calibrados por mercado.

## 9. Mejoras futuras prioritarias

- [ ] Arbitros.
- [ ] Entrenadores y tactica estructurada.
- [ ] Perfil e impacto marginal de jugadores.
- [ ] Movimiento de cuotas y CLV.
- [ ] Modelos por liga y mercado.
- [ ] Hazard live y simulacion Monte Carlo.
- [ ] Correlacion avanzada en combinadas.
- [ ] MLOps: feature store, model registry, drift, champion/challenger y rollback.
- [ ] Seguridad: rotacion, backups, incident response y threat model.
- [ ] Dashboard de rendimiento.

## 10. Auditoria de otra app

Estado: [R] pendiente de recibir.

Cuando se aporte la app, URL, capturas o codigo, se producira un inventario de pantallas, endpoints, mercados, reglas, datos, alertas, fortalezas, debilidades, riesgos e ideas. Se incorporara a esta Biblia, pero no se construira nada hasta priorizacion posterior.

## 11. Roadmap

### Fase 0 - Baseline
- [x] Main estable.
- [x] PR #155 y CI #426.
- [x] Biblia v1.0.

### Fase 1 - Produccion y primer pick
- [ ] Despliegue.
- [ ] Readiness.
- [ ] Radar.
- [ ] Propuesta.
- [ ] Human review.
- [ ] Pick shadow.

### Fase 2 - Validacion
- [ ] 20, 50 y 100 picks shadow.
- [ ] CLV, yield, calibracion y drawdown.

### Fase 3 - Datos a escala
- [ ] Biblioteca Tier A.
- [ ] Contexto real.
- [ ] Clima, arbitros, entrenadores, jugadores y movimientos.

### Fase 4 - Modelos elite
- [ ] Modelos por liga y mercado.
- [ ] Live hazard.
- [ ] Tactica y causalidad.
- [ ] Monte Carlo y dependencia.

### Fase 5 - Publicacion
- [CEO] Autorizacion.
- [ ] Publicacion manual, trazable y auditada.

### Fase 6 - Lider nacional
- [ ] Operacion 24/7.
- [ ] SLA y equipo humano.
- [ ] Cumplimiento, marca, premium y B2B.

## 12. Definicion de terminado

Una tarea solo se marca [x] cuando existe codigo o procedimiento, tests, CI, integracion, despliegue si aplica, validacion real, documentacion, observabilidad, rollback y owner.

## 13. Plantilla de tarea

```text
ID:
Departamento:
Tarea:
Estado: [ ] [~] [x] [!] [D] [R] [CEO]
Prioridad:
Impacto:
Dependencias:
Owner:
Branch:
PR:
CI:
Evidencia:
Ultima actualizacion:
Siguiente paso:
```

## 14. Proxima sesion

> Continuamos BetPro AI desde la Biblia Maestra. Actua como CTO. Verifica primero main, CI y despliegue. No repitas tareas [x]. Mantiene las reglas invariantes. Continua por Fase 1: desplegar, ejecutar readiness v3 y producir la primera propuesta real en shadow mode. Trabaja autonomamente sobre GitHub y detente solo ante una decision estrategica del CEO.

### Checklist inmediato
- [ ] Confirmar main y PR abiertos.
- [ ] Desplegar en Cloudflare.
- [ ] Ejecutar readiness v3.
- [ ] Validar providers.
- [ ] Ejecutar radar y contexto.
- [ ] Generar propuesta.
- [ ] Revision humana.
- [ ] Registrar pick shadow.

BetPro AI no sera lider por acumular modulos. Lo sera si produce decisiones trazables, obtiene mejores precios que el cierre, mantiene probabilidades calibradas y rechaza oportunidades debiles.