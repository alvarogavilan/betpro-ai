# BetPro Research Institute (BRI)

Estado: [~] fundación operativa construida; pendiente de alimentar fuentes reales, automatizar vigilancia y ejecutar validaciones.

## Misión

Convertir conocimiento mundial relevante en ventaja competitiva verificable para BetPro AI, respetando licencias, trazabilidad y validación científica.

El BRI no aprueba picks, no publica, no apuesta y no sustituye datos deportivos, Bet365, comité ni revisión humana.

## Organigrama

### Chief Knowledge Officer (CKO)

Responsable permanente de que la organización no deje de aprender.

KPIs:

- fuentes nuevas catalogadas;
- porcentaje con licencia resuelta;
- tiempo medio desde detección hasta revisión;
- hipótesis convertidas en experimentos;
- conocimiento validado;
- conocimiento integrado;
- fuentes obsoletas revisadas;
- impacto medido sobre CLV, calibración, riesgo o eficiencia.

### Wisdom Division

Localiza libros, papers, tesis, reglamentos, archivos, publicaciones históricas, datasets, conferencias y documentación oficial en cualquier idioma.

### Knowledge Extraction

Produce resúmenes propios, conceptos, hipótesis, variables, riesgos y posibles aplicaciones. No almacena ni redistribuye obras protegidas sin autorización.

### Validation Lab

Diseña experimentos reproducibles. Una idea solo puede pasar a los motores si supera controles de leakage, out-of-sample, calibración y relevancia práctica.

### Knowledge Graph

Relacionará fuentes, conceptos, variables, modelos, departamentos, competiciones, equipos, jugadores, decisiones y resultados.

### BetPro University

Distribuye conocimiento validado a los departamentos correspondientes mediante planes de estudio y fichas internas.

### Knowledge Watch

Función continua de vigilancia bibliográfica, científica, deportiva, tecnológica, regulatoria y competitiva.

## Ciclo obligatorio

1. DETECTED
2. CATALOGUED
3. IN_REVIEW
4. EXTRACTED
5. VALIDATION_PLANNED
6. VALIDATING
7. VALIDATED o REJECTED
8. INTEGRATED
9. revisión periódica u OBSOLETE

## Controles de adopción

Una fuente validada debe incluir:

- identificador único;
- título, autores, año, idioma y tipo;
- licencia o situación de uso resuelta;
- referencias trazables;
- resumen original interno;
- hipótesis aplicables;
- datos necesarios;
- plan de validación;
- evidencia de validación;
- departamentos destinatarios.

Una fuente integrada debe añadir referencias concretas a código, reglas, experimentos, documentación o modelos.

## Política de propiedad intelectual

Permitido:

- referencias y metadatos;
- obras de dominio público;
- papers y datasets open access conforme a su licencia;
- documentación oficial;
- resúmenes originales;
- conceptos, métodos y fórmulas no protegidos;
- material adquirido o autorizado.

Prohibido:

- copiar o redistribuir libros protegidos;
- guardar texto completo sin licencia;
- ocultar procedencia;
- presentar una fuente como validada sin experimento;
- distribuir conocimiento con licencia desconocida.

## Integración técnica inicial

Módulo: `src/research/knowledge-registry.js`

Capacidades:

- valida fuentes;
- normaliza metadatos;
- evita duplicados;
- bloquea adopción sin licencia resuelta;
- bloquea conocimiento sin hipótesis o evidencia;
- distribuye únicamente fuentes VALIDATED o INTEGRATED;
- genera un digest de revisiones pendientes y vencidas.

## Backlog

- [x] Modelo de fuente y estados.
- [x] Validación de licencia, trazabilidad y evidencia.
- [x] Plan de distribución interdepartamental.
- [x] Digest de seguimiento.
- [x] Pruebas unitarias.
- [ ] Registro persistente en KV o base de datos.
- [ ] Ingestión de catálogos permitidos.
- [ ] Descubrimiento multilingüe.
- [ ] Deduplicación por DOI, ISBN y URL canónica.
- [ ] Ranking de relevancia.
- [ ] Flujo de aprobación del CKO.
- [ ] Registro de experimentos.
- [ ] Grafo de conocimiento.
- [ ] Digest semanal automatizado.
- [ ] Métrica BetPro IQ basada en conocimiento validado, nunca en volumen bruto.

## Relación con Operation First Real Pick

El BRI avanza en paralelo, pero no bloquea el primer pick salvo cuando una regla o modelo dependa expresamente de conocimiento todavía no validado. El esfuerzo principal continúa en producción, readiness, radar Bet365 y propuesta real en shadow mode.
