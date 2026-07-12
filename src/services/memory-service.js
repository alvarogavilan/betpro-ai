export function todayKey(prefix, now = new Date()) {
  return `${prefix}:${now.toISOString().slice(0, 10)}`;
}

export async function getList(env, key) {
  if (!env.BETPRO_MEMORY) return [];
  const raw = await env.BETPRO_MEMORY.get(key);
  if (!raw) return [];
  try { return JSON.parse(raw) || []; } catch { return []; }
}

export async function putList(env, key, list) {
  if (!env.BETPRO_MEMORY) return false;
  await env.BETPRO_MEMORY.put(key, JSON.stringify(list));
  return true;
}

export async function appendList(env, key, item, limit = 500) {
  const list = await getList(env, key);
  list.unshift(item);
  await putList(env, key, list.slice(0, limit));
  return list.length;
}
