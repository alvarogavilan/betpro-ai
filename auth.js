import { getAuthConfig, normalizeRole, ROLE_LEVELS, ROLES } from './config.js';

function header(request, name) {
  return request?.headers?.get ? request.headers.get(name) : null;
}

function tokenFromRequest(request) {
  const authorization = header(request, 'authorization') || '';
  const bearer = authorization.match(/^Bearer\s+(.+)$/i);
  if (bearer) return bearer[1].trim();

  // Compatibilidad con integraciones simples y futuras API keys.
  const direct = header(request, 'x-betpro-admin-token') || header(request, 'x-betpro-token') || header(request, 'x-api-key');
  if (direct) return String(direct).trim();

  try {
    const url = new URL(request.url);
    return (url.searchParams.get('admin_token') || url.searchParams.get('token') || '').trim();
  } catch (e) {
    return '';
  }
}

// Punto único de resolución de identidad. En el futuro aquí pueden enchufarse JWT,
// Cloudflare Access o API Keys manteniendo estable el resto del Worker.
export function getRole(request, env = {}) {
  const config = getAuthConfig(env);
  const explicitRole = header(request, 'x-betpro-role');
  if (explicitRole && env.BETPRO_TRUST_ROLE_HEADER === '1') return normalizeRole(explicitRole);

  const token = tokenFromRequest(request);
  return token && config.tokenRoles[token] ? config.tokenRoles[token] : ROLES.GUEST;
}

export function hasRole(currentRole, requiredRole) {
  const current = normalizeRole(currentRole);
  const required = normalizeRole(requiredRole);
  return ROLE_LEVELS[current] >= ROLE_LEVELS[required];
}

export function isAdmin(requestOrRole, env = {}) {
  const role = typeof requestOrRole === 'string' ? requestOrRole : getRole(requestOrRole, env);
  return hasRole(role, ROLES.ADMIN);
}

export function isCEO(requestOrRole, env = {}) {
  const role = typeof requestOrRole === 'string' ? requestOrRole : getRole(requestOrRole, env);
  return hasRole(role, ROLES.CEO);
}

export function requireRole(request, env = {}, requiredRole = ROLES.USER) {
  const role = getRole(request, env);
  if (hasRole(role, requiredRole)) return { ok: true, role };
  return { ok: false, role, requiredRole: normalizeRole(requiredRole) };
}

export function forbiddenResponse(requiredRole) {
  return new Response(JSON.stringify({ ok: false, error: 'forbidden', requiredRole: normalizeRole(requiredRole) }), {
    status: 403,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export { ROLES };
