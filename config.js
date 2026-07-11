// Configuración centralizada de seguridad para BetPro AI.
// Este módulo traduce variables de entorno de Cloudflare en una política RBAC estable.

export const ROLES = Object.freeze({
  CEO: 'CEO',
  ADMIN: 'ADMIN',
  OPERATOR: 'OPERATOR',
  AI: 'AI',
  API: 'API',
  USER: 'USER',
  GUEST: 'GUEST',
});

// Jerarquía profesional: cada rol hereda los permisos de los niveles inferiores.
export const ROLE_LEVELS = Object.freeze({
  [ROLES.GUEST]: 0,
  [ROLES.USER]: 10,
  [ROLES.API]: 20,
  [ROLES.AI]: 30,
  [ROLES.OPERATOR]: 40,
  [ROLES.ADMIN]: 50,
  [ROLES.CEO]: 60,
});

export function normalizeRole(role) {
  const value = String(role || '').trim().toUpperCase();
  return Object.prototype.hasOwnProperty.call(ROLE_LEVELS, value) ? value : ROLES.GUEST;
}

function readJsonObject(value) {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (e) {
    return {};
  }
}

export function getAuthConfig(env = {}) {
  const configuredRoles = readJsonObject(env.BETPRO_ROLE_TOKENS);
  const tokenRoles = {};

  // Formato futuro recomendado: BETPRO_ROLE_TOKENS='{"token-seguro":"OPERATOR"}'.
  for (const [token, role] of Object.entries(configuredRoles)) {
    const cleanToken = String(token || '').trim();
    if (cleanToken) tokenRoles[cleanToken] = normalizeRole(role);
  }

  // Compatibilidad hacia atrás: el token histórico conserva permisos de ADMIN.
  if (env.BETPRO_ADMIN_TOKEN) tokenRoles[String(env.BETPRO_ADMIN_TOKEN)] = ROLES.ADMIN;

  // Variables opcionales preparadas para crecimiento sin reescribir el Worker.
  if (env.BETPRO_CEO_TOKEN) tokenRoles[String(env.BETPRO_CEO_TOKEN)] = ROLES.CEO;
  if (env.BETPRO_OPERATOR_TOKEN) tokenRoles[String(env.BETPRO_OPERATOR_TOKEN)] = ROLES.OPERATOR;
  if (env.BETPRO_AI_TOKEN) tokenRoles[String(env.BETPRO_AI_TOKEN)] = ROLES.AI;
  if (env.BETPRO_API_TOKEN) tokenRoles[String(env.BETPRO_API_TOKEN)] = ROLES.API;
  if (env.BETPRO_USER_TOKEN) tokenRoles[String(env.BETPRO_USER_TOKEN)] = ROLES.USER;

  return Object.freeze({ roles: ROLES, roleLevels: ROLE_LEVELS, tokenRoles: Object.freeze(tokenRoles) });
}
