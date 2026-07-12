export function ok(data, meta = {}) {
  return { ok: true, data, meta };
}

export function fail(error, meta = {}) {
  return { ok: false, error, meta };
}
