export function todayKey(prefix, now = new Date()) {
  return `${prefix}:${now.toISOString().slice(0, 10)}`;
}

export function memoryStore(env = {}) {
  return env.BETPRO_MEMORY || env.LIVE_KV || null;
}

export async function getList(env, key) {
  const store = memoryStore(env);
  if (!store) return [];
  const raw = await store.get(key);
  if (!raw) return [];
  try { return JSON.parse(raw) || []; } catch { return []; }
}

export async function putList(env, key, list) {
  const store = memoryStore(env);
  if (!store) return false;
  await store.put(key, JSON.stringify(list));
  return true;
}

export async function appendList(env, key, item, limit = 500) {
  const list = await getList(env, key);
  list.unshift(item);
  await putList(env, key, list.slice(0, limit));
  return list.length;
}
