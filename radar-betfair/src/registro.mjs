// Libro de picks: cada pick que llega a Telegram se apunta aquí (un fichero por pick) y se liquida solo cuando acaba el
// evento. Vive en la rama «registro-picks» del repositorio: historial público y comprobable de todo lo enviado.
//   <dir>/picks/<AAAA-MM-DD>/<id>.json   (día de España en que se envió)
//   <dir>/resumenes/<AAAA-MM-DD>.json    (resumen del día ya enviado)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { stakeValor, stakeDirecto, banca } from './plan.mjs';

export const diaMadrid = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));
export const horaMadrid = (d = new Date()) => { const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(d)).split(':').map(Number); return h * 60 + m; };
const num = (x) => String(x).replace('.', ',');
const signo = (x) => (x === 0 ? '0' : x > 0 ? `+${num(x)}` : num(x));
const seguro = (s) => String(s).replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120);
const CUOTA_NBA = 1.87;

// ------------------------------------------------------------------ fichas normalizadas
export function deNba(p, b = banca(), ahora = new Date()) {
  const sel = p.mercado === 'total' ? `${p.lado === 'OVER' ? 'Más' : 'Menos'} de ${num(p.linea)} puntos`
    : `${p.lado === 'LOCAL' ? p.home_team : p.away_team} ${signo(p.lado === 'LOCAL' ? p.linea : -p.linea)}`;
  return { id: `nba-${p.id}-${p.mercado}`, tipo: 'nba', enviado: ahora.toISOString(), inicio: p.start_time_utc, partido: `${p.home_team} – ${p.away_team}`,
    seleccion: sel, cuota: CUOTA_NBA, importe: stakeValor('NBA2_K2', p.ev_prev, CUOTA_NBA, b), estado: 'pendiente',
    resolver: { home: p.home_team, away: p.away_team, mercado: p.mercado, lado: p.lado, linea: p.linea } };
}
/** Fecha y hora de football-data (UK) → ISO UTC (UK = UTC en invierno, UTC+1 en verano; aproximado sin importancia). */
export function inicioFd(fecha, hora) {
  if (/^\d{4}-\d\d-\d\d$/.test(String(fecha))) { const t = Date.parse(`${fecha}T${hora || '15:00'}:00Z`); return Number.isFinite(t) ? new Date(t).toISOString() : null; }
  const [d, m, y] = String(fecha).split('/'); const yy = y?.length === 2 ? `20${y}` : y;
  if (!yy) return null; const t = Date.parse(`${yy}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${hora || '15:00'}:00Z`);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}
export function deEmpate(p, b = banca(), ahora = new Date()) {
  const ini = inicioFd(p.fecha, p.hora);
  return { id: `emp-${p.liga}-${seguro(p.local)}-${seguro(p.visitante)}-${(ini || '').slice(0, 10)}`, tipo: 'empate', enviado: ahora.toISOString(), inicio: ini,
    partido: `${p.local} – ${p.visitante}`, seleccion: 'Empate (X)', cuota: p.cuotaMinima, importe: stakeValor('GRATIS_EMPATE', p.valor, p.cuota, b), estado: 'pendiente',
    resolver: { div: p.liga, local: p.local, visitante: p.visitante } };
}
export function deEsports(p, b = banca(), ahora = new Date()) {
  return { id: `esp-${p.id}`, tipo: 'esports', enviado: ahora.toISOString(), inicio: p.inicio, partido: `${p.local} – ${p.visitante}`,
    seleccion: `Gana ${p.equipo}`, cuota: p.cuotaMinima, importe: stakeValor('ESPORTS', p.valor, p.cuotaMinima, b), estado: 'pendiente',
    resolver: { evento: p.id, lado: p.lado, juego: p.juego } };
}
export function deDirecto(p, cuota, b = banca(), ahora = new Date()) {
  return { id: `dir-${p.liga}-${p.id}`, tipo: 'directo', enviado: ahora.toISOString(), inicio: ahora.toISOString(), partido: `${p.local} – ${p.visitante}`,
    seleccion: `Más de 2,5 goles en la 1ª parte (iba ${p.gl}-${p.gv}, min ${p.minuto})`, cuota, importe: stakeDirecto(b), estado: 'pendiente',
    resolver: { liga: p.liga, evento: String(p.id), dia: ahora.toISOString().slice(0, 10), minuto: p.minuto } };
}

// ------------------------------------------------------------------ ficheros
const fPick = (dir, r) => path.join(dir, 'picks', diaMadrid(r.enviado), `${seguro(r.id)}.json`);
/** Apunta los picks (si ya estaba, no lo toca). Devuelve cuántos nuevos. */
export function anotar(dir, recs) {
  let n = 0;
  for (const r of recs) {
    const f = fPick(dir, r); if (fs.existsSync(f)) continue;
    // el mismo pick ya enviado otro día (p. ej. un empate que vuelve a salir por la tarde) no se duplica
    if (leer(dir).some((x) => x.id === r.id)) continue;
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(r, null, 1) + '\n'); n++;
  }
  return n;
}
export function leer(dir, dias = null) {
  const out = [], base = path.join(dir, 'picks');
  let ds = []; try { ds = fs.readdirSync(base).sort(); } catch { return out; }
  if (dias) ds = ds.slice(-dias);
  for (const d of ds) for (const f of fs.readdirSync(path.join(base, d))) {
    try { const r = JSON.parse(fs.readFileSync(path.join(base, d, f), 'utf8')); r._f = path.join(base, d, f); out.push(r); } catch {}
  }
  return out;
}
export function guardar(r) { const { _f, ...x } = r; fs.writeFileSync(_f, JSON.stringify(x, null, 1) + '\n'); }

/** Sube los cambios a la rama del registro (reintenta si otro proceso subió antes). No falla nunca: devuelve true/false. */
export function sincronizar(dir, mensaje = 'Registro de picks') {
  if (!fs.existsSync(path.join(dir, '.git'))) return false;
  const git = (...a) => execFileSync('git', ['-C', dir, ...a], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  try {
    git('add', '-A');
    try { git('diff', '--cached', '--quiet'); return true; } catch {}   // sin cambios
    git('-c', 'user.name=registro-picks[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit', '-qm', mensaje);
    for (let i = 0; i < 4; i++) {
      try { git('push', '-q', 'origin', 'HEAD:registro-picks'); return true; }
      catch { try { git('pull', '-q', '--rebase', '-X', 'theirs', 'origin', 'registro-picks'); } catch { try { git('rebase', '--abort'); } catch {} } }
    }
  } catch (e) { console.log(`registro: no se pudo subir (${String(e.message).split('\n')[0]})`); }
  return false;
}
