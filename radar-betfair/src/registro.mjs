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
  if (p.lado === 'H' || p.lado === 'A') return { id: `val-${p.liga}-${seguro(p.local)}-${seguro(p.visitante)}-${p.lado}-${(ini || '').slice(0, 10)}`, tipo: 'valor', enviado: ahora.toISOString(), inicio: ini,
    partido: `${p.local} – ${p.visitante}`, seleccion: `Gana ${p.equipo} (${p.lado === 'H' ? '1' : '2'})`, cuota: p.cuotaMinima, importe: stakeValor('GRATIS_EMPATE', p.valor, p.cuota, b), estado: 'pendiente',
    resolver: { div: p.liga, local: p.local, visitante: p.visitante, lado: p.lado } };
  return { id: `emp-${p.liga}-${seguro(p.local)}-${seguro(p.visitante)}-${(ini || '').slice(0, 10)}`, tipo: 'empate', enviado: ahora.toISOString(), inicio: ini,
    partido: `${p.local} – ${p.visitante}`, seleccion: 'Empate (X)', cuota: p.cuotaMinima, importe: stakeValor('GRATIS_EMPATE', p.valor, p.cuota, b), estado: 'pendiente',
    resolver: { div: p.liga, local: p.local, visitante: p.visitante } };
}
export function deEsports(p, b = banca(), ahora = new Date()) {
  return { id: `esp-${p.id}`, tipo: 'esports', enviado: ahora.toISOString(), inicio: p.inicio, partido: `${p.local} – ${p.visitante}`,
    seleccion: `Gana ${p.equipo}`, cuota: p.cuotaMinima, importe: stakeValor('ESPORTS', p.valor, p.cuotaMinima, b), estado: 'pendiente',
    resolver: { evento: p.id, lado: p.lado, juego: p.juego } };
}
export function deTenis(p, b = banca(), ahora = new Date()) {
  return { id: `ten-${seguro(String(p.id))}-${seguro(p.jugador)}`, tipo: 'tenis', enviado: ahora.toISOString(), inicio: p.inicio, partido: `${p.jugador} – ${p.rival}`,
    seleccion: `Gana ${p.jugador}`, cuota: p.cuotaMinima, importe: stakeValor('TENIS_ATP', p.valor, p.cuotaMinima, b), estado: 'pendiente',
    resolver: { jugador: p.jugador, rival: p.rival, torneo: p.torneo } };
}
export function deDirecto(p, cuota, b = banca(), ahora = new Date()) {
  return { id: `dir-${p.liga}-${p.id}`, tipo: 'directo', enviado: ahora.toISOString(), inicio: ahora.toISOString(), partido: `${p.local} – ${p.visitante}`,
    seleccion: `Más de 2,5 goles en la 1ª parte (iba ${p.gl}-${p.gv}, min ${p.minuto})`, cuota, importe: stakeDirecto(b), estado: 'pendiente',
    resolver: { liga: p.liga, evento: String(p.id), dia: ahora.toISOString().slice(0, 10), minuto: p.minuto },
    ...(p.smarkets ? { smarkets: p.smarkets } : {}) };
}

// ------------------------------------------------------------------ ficheros
const fPick = (dir, r) => path.join(dir, 'picks', diaMadrid(r.enviado), `${seguro(r.id)}.json`);
/** Apunta los picks (si ya estaba, no lo toca). Devuelve cuántos nuevos. */
export function anotar(dir, recs) {
  let n = 0;
  for (const r0 of recs) {
    const f = fPick(dir, r0); if (fs.existsSync(f)) continue;
    // el mismo pick ya enviado otro día (p. ej. un empate que vuelve a salir por la tarde) no se duplica
    if (leer(dir).some((x) => x.id === r0.id)) continue;
    const r = esReal(r0) && r0.num == null ? { ...r0, num: siguienteNumero(dir, new Date(r0.enviado)) } : r0;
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
/** Pick con dinero (ni papel ni laboratorio): son los únicos que se numeran, se listan y suman en el balance. */
export const esReal = (r) => !r.papel && r.tipo !== 'directo_lab';
/** Cuota desde la que se puede entrar en un aviso del directo (la mínima del aviso menos un 1,5 %). */
export const entradaDirecto = (q) => Math.ceil(q * 0.985 * 100) / 100;
/** ¿Consta que se podía apostar a la cuota pedida? En el directo solo si el mercado (Smarkets) la pagaba en ese momento o si el usuario
 *  apuntó la suya: el 23/12/2026 se vio que en 38 de 41 avisos con precio el mercado pagaba menos de la mínima y aun así se sumaban. */
export const precioConfirmado = (r) => (['ncaab', 'descanso', 'vivo'].includes(r.tipo) && +(r.mercado || 0) >= entradaDirecto(+r.cuota)) || !['directo', 'ncaab', 'descanso', 'vivo', 'tarjeta'].includes(r.tipo) || +r.cuotaTomada > 1 || +(r.smarkets?.cuota || 0) >= entradaDirecto(+r.cuota);
/** Los que suman en el balance: con dinero y con el precio confirmado. */
export const cuenta = (r) => esReal(r) && precioConfirmado(r);
/** Número que le toca al siguiente pick con dinero de ese día (hora de Madrid). */
export function siguienteNumero(dir, ahora = new Date()) { const d = diaMadrid(ahora); return 1 + leer(dir, 3).filter((r) => esReal(r) && diaMadrid(r.enviado) === d).length; }
/** Guarda el message_id de Telegram del aviso, para que el resultado llegue como respuesta a ese mensaje. */
export function marcarMensaje(dir, id, msg) { if (!msg) return; const r = leer(dir, 5).find((x) => x.id === id); if (r) { r.msg = msg; guardar(r); } }
export function guardar(r) { const { _f, ...x } = r; fs.writeFileSync(_f, JSON.stringify(x, null, 1) + '\n'); }

// Identidad de git en TODAS las órdenes: sin ella el «pull --rebase» falla en GitHub Actions («Please tell me who you are»)
// y el libro se quedaba sin subir en cuanto otro proceso había subido antes (así se perdieron 3 avisos del 04/12/2026).
const ID_GIT = ['-c', 'user.name=registro-picks[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com'];
/** Junta el libro local con la rama «registro-picks» y sube lo que falte (también commits que quedaron sin subir antes).
 *  Se llama tras apuntar un pick y al empezar cada liquidación (así cada proceso ve los picks de los demás).
 *  No falla nunca: devuelve true/false y, si no puede, lo dice en el log. */
/** Competición del pick para el desglose de la app (código de liga, torneo o juego). */
export function ligaDe(r) {
  const x = r.resolver || {};
  return x.liga || x.torneo || x.juego || (r.tipo === 'nba' ? 'NBA' : r.tipo === 'nfl' ? 'NFL' : r.tipo === 'ncaab' || r.tipo === 'pista' || r.tipo === 'descanso' || r.tipo === 'vivo' ? 'NCAAB' : '') || '';
}
/** Copia compacta del libro para la app (app/libro.json): un objeto por pick, sin los retirados. */
export function libroApp(recs) {
  return recs.filter((r) => !(r.estado === 'sin_resultado' && /retirad/i.test(r.nota || ''))).map((r) => ({
    id: r.id, ...(r.num ? { num: r.num } : {}), dia: path.basename(path.dirname(r._f || '')) || String(r.enviado || '').slice(0, 10), tipo: r.tipo, partido: r.partido, sel: r.seleccion,
    cuota: r.cuotaTomada || r.cuota, imp: r.importe, estado: r.estado, marcador: r.marcador || '', detalle: r.detalle || '',
    enviado: r.enviado || null, inicio: r.inicio || null, liq: r.liquidado || null,
    ...(r.smarkets?.cuota ? { sm: r.smarkets.cuota } : {}), ...(r.papel ? { papel: true } : {}), ...(Number.isFinite(r.neto) ? { neto: r.neto } : {}), ...(r.premio ? { premio: 1 } : {}), ...(precioConfirmado(r) ? {} : { sp: 1 }),
    ...(ligaDe(r) ? { liga: ligaDe(r) } : {}),
    ...(Number.isFinite(r.clv) ? { clv: r.clv } : {}), ...(r.cierre?.justa ? { cierre: r.cierre.justa } : {}) })).sort((a, b) => String(a.enviado).localeCompare(String(b.enviado)));
}
export function sincronizar(dir, mensaje = 'Registro de picks', log = console.log) {
  if (!fs.existsSync(path.join(dir, '.git'))) return false;
  try { fs.mkdirSync(path.join(dir, 'app'), { recursive: true }); fs.writeFileSync(path.join(dir, 'app', 'libro.json'), JSON.stringify({ actualizado: new Date().toISOString(), picks: libroApp(leer(dir)) }) + '\n'); } catch {}
  const git = (...a) => execFileSync('git', ['-C', dir, ...ID_GIT, ...a], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  const corto = (e) => String(e?.stderr || e?.message || e).trim().split('\n').pop();
  let ultimo = '';
  try {
    git('add', '-A');
    try { git('diff', '--cached', '--quiet'); } catch { git('commit', '-qm', mensaje); }
    let remoto = true; try { git('ls-remote', '--exit-code', '--heads', 'origin', 'registro-picks'); } catch { remoto = false; }
    for (let i = 0; i < 5; i++) {
      if (remoto) {
        try { git('pull', '-q', '--rebase', '-X', 'theirs', 'origin', 'registro-picks'); }
        catch (e) {
          ultimo = corto(e); try { git('rebase', '--abort'); } catch {}
          // si el rebase no puede, se junta con merge (gana lo local en caso de choque)
          try { git('pull', '-q', '--no-rebase', '--no-edit', '-X', 'ours', 'origin', 'registro-picks'); } catch (e2) { ultimo = corto(e2); try { git('merge', '--abort'); } catch {} }
        }
        try { if (git('rev-list', '--count', 'FETCH_HEAD..HEAD').trim() === '0') return true; } catch {}   // nada que subir
      }
      try { git('push', '-q', 'origin', 'HEAD:registro-picks'); return true; } catch (e) { ultimo = corto(e); remoto = true; }
      try { execFileSync('sleep', [String(2 * (i + 1))]); } catch {}
    }
  } catch (e) { ultimo = corto(e); }
  log(`registro: NO se pudo subir el libro (${ultimo}); se reintenta en la próxima vuelta`);
  return false;
}

/** Alarma de racha mala (sin anotar nada: usa el libro de picks enviados y liquidados).
 *  Caída = lo perdido desde el máximo de ganancia acumulada; se mide también en «importes medios».
 *  Avisa si la caída llega a 10 importes medios o hay 8 fallos seguidos (los métodos aprobados aguantan eso con normalidad;
 *  más allá conviene bajar importes a la mitad hasta recuperar la mitad de la caída). */
export function rachaMala(recs, umbralImportes = 10, umbralSeguidos = 8) {
  const cerr = recs.filter((r) => (r.estado === 'ganada' || r.estado === 'perdida') && r.tipo !== 'cubierto' && cuenta(r))
    .sort((a, b) => String(a.liquidado || a.enviado).localeCompare(String(b.liquidado || b.enviado)));
  if (cerr.length < 5) return null;
  let acc = 0, max = 0, seguidos = 0, desde = 0;
  cerr.forEach((r, i) => {
    const imp = +r.importe || 0, q = +(r.cuotaTomada || r.cuota) || 0;
    acc += r.estado === 'ganada' ? imp * (q - 1) : -imp;
    if (acc >= max) { max = acc; desde = i + 1; }
    seguidos = r.estado === 'perdida' ? seguidos + 1 : 0;
  });
  const medio = cerr.reduce((s, r) => s + (+r.importe || 0), 0) / cerr.length;
  const caida = Math.round((max - acc) * 100) / 100, enImportes = medio > 0 ? caida / medio : 0;
  return { caida, enImportes, seguidos, apuestas: cerr.length - desde, alarma: enImportes >= umbralImportes || seguidos >= umbralSeguidos, acumulado: Math.round(acc * 100) / 100 };
}
export function textoRacha(r) {
  if (!r || !r.alarma) return '';
  const n = (x) => x.toFixed(2).replace('.', ',').replace(',00', '');
  return `⚠️ <b>Racha mala</b>: −${n(r.caida)} € desde el mejor momento (${r.apuestas} apuestas${r.seguidos >= 3 ? `, ${r.seguidos} fallos seguidos` : ''}, unos ${Math.round(r.enImportes)} importes). ` +
    'Es una racha que puede pasar, pero por prudencia <b>apuesta la mitad</b> de lo que dice cada pick hasta recuperar la mitad de lo perdido.';
}
