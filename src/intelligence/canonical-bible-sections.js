export const CANONICAL_BIBLE_SECTIONS = Object.freeze([
  {
    id: 'immutable-pick-flow',
    title: 'Flujo obligatorio del primer pick real',
    body: 'El orden obligatorio es Bet365 verificada, evidencia histórica, evidencia deportiva, evidencia de mercado, tesis deportiva, comité con vetos reales, estado PENDING_HUMAN_REVIEW, Shadow Ledger, aprobación humana y publicación controlada. Ningún agente puede saltarse etapas.',
    tags: ['picks', 'bet365', 'committee', 'human-review', 'shadow-ledger'],
    references: ['docs/PROJECT_CONTINUATION_HANDOFF.md', 'docs/governance/PERMANENT_MULTILANE_CHARTER.md'],
    source: 'BETPRO_BIBLE',
    updatedAt: '2026-07-17'
  },
  {
    id: 'safety-boundaries',
    title: 'Límites de seguridad y efectos externos',
    body: 'Las apuestas automáticas y los pagos están desactivados. La aprobación automática de picks está prohibida. X y Telegram solo pueden publicar con aprobación humana explícita, identidad del aprobador, referencia inmutable y evidencia o Shadow Ledger asociado.',
    tags: ['safety', 'payments', 'betting', 'x', 'telegram'],
    references: ['docs/governance/INTERACTIVE_BIBLE_AND_AUTONOMOUS_DIRECTOR.md'],
    source: 'BETPRO_BIBLE',
    updatedAt: '2026-07-17'
  },
  {
    id: 'company-ai-direction',
    title: 'Dirección de la inteligencia interna BetPro',
    body: 'La inteligencia interna es una plataforma gobernada con enrutamiento de modelos, agentes especialistas, herramientas, recuperación, memoria y evaluaciones. Convierte solicitudes de empleados y directores en planes dependientes, ejecuta solo herramientas autorizadas y pausa ante acciones sensibles.',
    tags: ['ai', 'director', 'employees', 'agents', 'tools'],
    references: ['docs/ai/BETPRO_INTELLIGENCE_PLATFORM.md', 'docs/governance/INTERACTIVE_BIBLE_AND_AUTONOMOUS_DIRECTOR.md'],
    source: 'BETPRO_BIBLE',
    updatedAt: '2026-07-17'
  },
  {
    id: 'bible-governance',
    title: 'Gobierno de la Biblia interactiva',
    body: 'La Biblia es la memoria canónica y consultable de la empresa. Las respuestas deben estar respaldadas por secciones versionadas y devolver citas. Los cambios materiales confirmados deben actualizar la Biblia o el handoff, con referencia de commit o pull request y aprobación identificable cuando exista una mutación.',
    tags: ['bible', 'memory', 'governance', 'citations'],
    references: ['docs/PROJECT_CONTINUATION_HANDOFF.md', 'docs/governance/INTERACTIVE_BIBLE_AND_AUTONOMOUS_DIRECTOR.md'],
    source: 'BETPRO_BIBLE',
    updatedAt: '2026-07-17'
  },
  {
    id: 'operational-priority',
    title: 'Prioridad operativa permanente',
    body: 'Los picks son la prioridad operativa absoluta hasta estabilizar el flujo del primer candidato real. Los demás carriles continúan en paralelo sin sustituir ni frenar el carril de picks. Cada cambio debe corregir el bloqueo real más cercano y evitar trabajo especulativo.',
    tags: ['priority', 'picks', 'multilane', 'operations'],
    references: ['docs/PROJECT_CONTINUATION_HANDOFF.md', 'docs/governance/PERMANENT_MULTILANE_CHARTER.md'],
    source: 'BETPRO_BIBLE',
    updatedAt: '2026-07-17'
  }
]);

export default CANONICAL_BIBLE_SECTIONS;
