import { appendList, getList, putList, todayKey } from './memory-service.js';

const REQUESTS_KEY = 'revenue:founder_requests';

export async function allRequests(env) {
  return await getList(env, REQUESTS_KEY);
}

export async function saveRequests(env, list) {
  return await putList(env, REQUESTS_KEY, list);
}

export function nextFounderId(list) {
  const n = (list?.length || 0) + 1;
  return `FOUNDER-${String(n).padStart(6, '0')}`;
}

export function buildFounderRequest(form, list, now = new Date()) {
  const id = nextFounderId(list);
  const iso = now.toISOString();
  return {
    id,
    name: String(form.get('name') || '').trim(),
    contact: String(form.get('contact') || '').trim(),
    plan: String(form.get('plan') || 'founder_monthly'),
    paymentMethod: String(form.get('paymentMethod') || 'bizum'),
    source: String(form.get('source') || 'direct'),
    note: String(form.get('note') || ''),
    status: 'pending_payment',
    createdAt: iso,
    updatedAt: iso,
    events: [{ type: 'request.created', at: iso }]
  };
}

export async function createFounderRequest(env, form, now = new Date()) {
  const list = await allRequests(env);
  const item = buildFounderRequest(form, list, now);
  list.unshift(item);
  await saveRequests(env, list);
  await appendList(env, todayKey('events', now), { type: 'founder.request.created', at: item.createdAt, id: item.id, source: item.source });
  return item;
}

export async function updateFounderStatus(env, form, now = new Date()) {
  const id = String(form.get('id') || '');
  const status = String(form.get('status') || '');
  const list = await allRequests(env);
  const iso = now.toISOString();
  const idx = list.findIndex(x => x.id === id);
  if (idx < 0) return { found: false, id, status };
  list[idx].status = status;
  list[idx].updatedAt = iso;
  list[idx].events = list[idx].events || [];
  list[idx].events.push({ type: `status.${status}`, at: iso, actor: 'CEO/manual' });
  await saveRequests(env, list);
  await appendList(env, todayKey('events', now), { type: 'founder.status.updated', at: iso, id, status });
  return { found: true, request: list[idx], id, status };
}
