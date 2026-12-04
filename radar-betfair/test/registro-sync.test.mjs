// El libro de picks se sube aunque otro proceso haya subido antes y aunque git no tenga identidad configurada
// (como en GitHub Actions). El 04/12/2026 se perdieron 3 avisos del directo por esto.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { sincronizar, anotar, leer } from '../src/registro.mjs';

const ID = ['-c', 'user.name=t', '-c', 'user.email=t@t'];
const g = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const pick = (id, dia) => ({ id, tipo: 'directo', enviado: `${dia}T19:00:00Z`, partido: id, seleccion: 'x', cuota: 1.8, importe: 100, estado: 'pendiente' });

test('dos procesos suben al libro sin perder picks y sin identidad global de git', () => {
  const viejo = { ...process.env };
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'reg-'));
  process.env.GIT_CONFIG_GLOBAL = path.join(t, 'vacio'); process.env.GIT_CONFIG_NOSYSTEM = '1';
  for (const k of ['GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL', 'EMAIL']) delete process.env[k];
  try {
    const remoto = path.join(t, 'remoto.git'); execFileSync('git', ['init', '-q', '--bare', '-b', 'registro-picks', remoto]);
    const ini = path.join(t, 'ini'); execFileSync('git', ['init', '-q', '-b', 'registro-picks', ini]);
    fs.writeFileSync(path.join(ini, 'README.md'), '# Libro\n'); g(ini, 'add', '-A'); g(ini, ...ID, 'commit', '-qm', 'ini'); g(ini, 'push', '-q', remoto, 'HEAD:registro-picks');
    const A = path.join(t, 'A'), B = path.join(t, 'B'), C = path.join(t, 'C');
    for (const d of [A, B]) execFileSync('git', ['clone', '-q', '--branch', 'registro-picks', remoto, d]);
    // B sube primero (p. ej. los picks de la tarde)
    anotar(B, [pick('emp-1', '2026-12-04')]); assert.equal(sincronizar(B, 'tarde', () => {}), true);
    // A, que se clonó antes, apunta un aviso del directo: tiene que juntar y subir
    anotar(A, [pick('dir-1', '2026-12-04')]); assert.equal(sincronizar(A, 'directo', () => {}), true);
    // un commit que se quedó sin subir en una vuelta anterior se sube en la siguiente, aunque no haya cambios nuevos
    anotar(A, [pick('dir-2', '2026-12-04')]); g(A, 'add', '-A'); g(A, ...ID, 'commit', '-qm', 'sin subir');
    assert.equal(sincronizar(A, 'nada nuevo', () => {}), true);
    execFileSync('git', ['clone', '-q', '--branch', 'registro-picks', remoto, C]);
    assert.deepEqual(leer(C).map((r) => r.id).sort(), ['dir-1', 'dir-2', 'emp-1']);
    // y B, al sincronizar, ve los de A
    assert.equal(sincronizar(B, 'traer', () => {}), true);
    assert.deepEqual(leer(B).map((r) => r.id).sort(), ['dir-1', 'dir-2', 'emp-1']);
  } finally { for (const k of Object.keys(process.env)) if (!(k in viejo)) delete process.env[k]; Object.assign(process.env, viejo); fs.rmSync(t, { recursive: true, force: true }); }
});
