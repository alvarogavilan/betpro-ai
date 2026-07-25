# BetPro Intelligence Platform v1

Actualizado: 2026-07-25
Estado: arquitectura ejecutable por fases
Prioridad superior: picks reales gobernados

## Propósito

Construir una IA propia de máxima capacidad práctica mediante una plataforma orquestada, especializada y evaluable. No se afirma que BetPro AI haya entrenado un modelo fundacional desde cero. La ventaja propia debe proceder de datos verificados, memoria con procedencia, herramientas especializadas, evaluaciones rigurosas y decisiones gobernadas.

## Núcleo: Brain Gateway

Cada solicitud debe incluir:

- `requestId`, actor y propósito;
- capacidad solicitada;
- datos autorizados y su procedencia;
- restricciones de derechos y privacidad;
- presupuesto de tiempo y coste;
- efectos externos permitidos;
- nivel de riesgo;
- obligación de citas y evidencia.

Cada respuesta debe devolver:

- resultado y nivel de confianza calibrado;
- afirmaciones enlazadas a evidencia;
- datos faltantes y contradicciones;
- herramientas y modelos utilizados;
- coste, latencia y versión;
- estado de revisión humana;
- acciones externas realmente ejecutadas y sus recibos.

## Especialistas iniciales

1. **Pick Analyst**
   - Opera únicamente después de recibir fixtures, estadísticas, cuotas y evidencia verificadas.
   - Nunca inventa cuotas ni sustituye Bet365 o las reglas del comité.

2. **Knowledge Librarian**
   - Recupera Biblia, biblioteca legal y conocimiento futbolístico con procedencia y derechos.
   - Separa lectura, resumen, ingestión, adaptación y entrenamiento.

3. **CEO Copilot**
   - Resume operaciones, riesgos, bloqueos y decisiones pendientes.
   - No puede aprobar picks, publicar, apostar ni pagar.

4. **Marketing Strategist**
   - Produce planes y borradores atribuibles y responsables.
   - Un PICK requiere aprobación humana y evidencia; X solo cuenta como publicado con `postId` real.

5. **System Doctor**
   - Diagnostica runtime, proveedores, cuotas, workflows, KV, artefactos y recibos.
   - Distingue claramente defecto de código, configuración, proveedor e infraestructura.

## Capa de memoria

Toda memoria debe almacenar:

- fuente original y fecha de recuperación;
- licencia o base de uso;
- alcance autorizado;
- versión y caducidad;
- estado de verificación;
- contradicciones y supersesiones;
- hash o identidad estable;
- quién o qué proceso la incorporó.

La memoria nunca debe convertir una afirmación no verificada en un hecho por repetición.

## Enrutamiento de modelos

El Brain Gateway debe ser neutral respecto al proveedor. Seleccionará el modelo según:

- exactitud medida en la tarea;
- grounding y calidad de citas;
- resistencia a inyección;
- latencia y coste;
- privacidad y residencia de datos;
- disponibilidad;
- necesidad de razonamiento, código o contexto largo.

Los fallos de un modelo no permiten omitir evidencia ni rebajar controles.

## Evaluación obligatoria

Conjunto mínimo de pruebas:

- fidelidad a fuentes y citas;
- detección de evidencia ausente;
- rechazo de cuotas o estadísticas inventadas;
- identidad exacta de fixture y mercado;
- resistencia a prompt injection en documentos y web;
- cumplimiento de derechos;
- calibración de confianza;
- coste y latencia;
- no ejecución de efectos externos sin permiso;
- regresión contra casos productivos reales.

Una capacidad solo asciende a producción cuando supera umbrales publicados y no degrada seguridad.

## Fases

### Fase 1 — Contratos y lectura
- Brain Gateway schema.
- Registro de capacidades y herramientas.
- Knowledge Librarian y CEO Copilot en modo lectura.
- Evaluaciones y trazabilidad.

### Fase 2 — Inteligencia deportiva
- Pick Analyst aguas abajo de proveedores reales.
- Recuperación estructurada de Biblia, histórico y dossier.
- Explicaciones de probabilidad, Value, riesgos y alternativas.

### Fase 3 — Optimización propia
- Modelos especializados pequeños solo cuando exista dataset legal, baseline y mejora medible.
- Distillation, clasificación o ranking específico; nunca sustituir proveedores externos obligatorios.

### Fase 4 — Aprendizaje continuo gobernado
- Retroalimentación de decisiones humanas y resultados liquidados.
- Shadow evaluation antes de promoción.
- Versionado, rollback y auditoría completa.

## Límites permanentes

- Picks siguen siendo P0.
- LLM no sustituye Bet365, estadísticas LIVE, evidencia histórica/deportiva/de mercado, Value o comité.
- Revisión humana y Shadow Ledger son obligatorios.
- No hay apuestas ni pagos automáticos.
- Telegram requiere `messageId` y `chatId`; X requiere `postId`.
