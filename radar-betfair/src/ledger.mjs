// Registro propio: un CSV que nunca borra filas y un JSON con el estado del radar.
import fs from 'node:fs';
import path from 'node:path';

export const COLUMNS = ['id', 'fecha_hora', 'tipo', 'liga', 'partido', 'mercado', 'seleccion', 'minuto', 'goles_al_avisar',
  'cuota', 'prob_modelo', 'importe', 'market_id', 'selection_id', 'resultado', 'beneficio', 'detalle'];

const esc = (v) => {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function parseCsv(text) {
  const rows = [];
  let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const [head, ...body] = rows;
  return (body || []).filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

export class Ledger {
  constructor(dir) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
    this.csvPath = path.join(dir, 'registro.csv');
    this.statePath = path.join(dir, 'estado.json');
    this.rows = fs.existsSync(this.csvPath) ? parseCsv(fs.readFileSync(this.csvPath, 'utf8')) : [];
    try { this.state = JSON.parse(fs.readFileSync(this.statePath, 'utf8')); } catch { this.state = {}; }
    this.state.lambdas ??= {};   // eventId -> { lambda, at }
    this.state.sent ??= {};      // clave de aviso -> fecha
  }

  add(row) {
    const full = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, fecha_hora: new Date().toISOString(),
      resultado: 'pendiente', beneficio: '', ...row };
    this.rows.push(full);
    this.save();
    return full;
  }

  pending() { return this.rows.filter((r) => r.resultado === 'pendiente' && r.market_id); }

  save() {
    const text = [COLUMNS.join(','), ...this.rows.map((r) => COLUMNS.map((c) => esc(r[c])).join(','))].join('\n') + '\n';
    fs.writeFileSync(this.csvPath + '.tmp', text);
    fs.renameSync(this.csvPath + '.tmp', this.csvPath);
    // Limpia estado viejo (más de 2 días) para que no crezca sin fin.
    const cut = Date.now() - 2 * 86400_000;
    for (const [k, v] of Object.entries(this.state.lambdas)) if (v.at < cut) delete this.state.lambdas[k];
    for (const [k, v] of Object.entries(this.state.sent)) if (v < cut) delete this.state.sent[k];
    fs.writeFileSync(this.statePath, JSON.stringify(this.state));
  }

  summary(tipo) {
    const rs = this.rows.filter((r) => r.tipo === tipo && r.resultado !== 'pendiente' && r.resultado !== 'nula');
    const won = rs.filter((r) => r.resultado === 'ganada').length;
    const profit = rs.reduce((s, r) => s + (Number(r.beneficio) || 0), 0);
    return { n: rs.length, ganadas: won, pct: rs.length ? won / rs.length : null, beneficio: Math.round(profit * 100) / 100,
      pendientes: this.rows.filter((r) => r.tipo === tipo && r.resultado === 'pendiente').length };
  }
}
