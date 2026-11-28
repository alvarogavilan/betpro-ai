import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLeader, parseGameLog, teamProfile } from '../src/nba.mjs';

const PAGE = `== Game log ==
=== Preseason ===
|- {{Game-won}}
| 1
| October 4
| Utah
| {{NBA game|id=1|pf=97|pa=109}}
| X (1)
| X (1)
| X (1)
| A
| 0–1
=== Regular season ===
{{NBA game log start|Denver Nuggets|end_year=2027}}
|- {{Game-won}}
| 1
| October 22
| @ [[2026–27 Golden State Warriors season|Golden State]]
| {{NBA game|id=2|pf=120|pa=110}}
| [[Jamal Murray]] (30)
| [[Nikola Jokić]] (14)
| Jokić (11)
| [[Chase Center]]<br>18,064
| 1–0
|- {{Game-lost}}
| 2
| October 24
| [[2026–27 Phoenix Suns season|Phoenix]]
| {{NBA game|id=3|pf=118|pa=121|ot=1}}
| Nikola Jokic (35)
| ''{{tooltip|Tied|Gordon, Jokić}}'' (9)
| Murray, Jokić (8)
| [[Ball Arena]]<br>19,842
| 1–1
=== Playoffs ===
|- {{Game-won}}
| 1
| April 20
| X
| {{NBA game|id=4|pf=1|pa=0}}
`;

test('líderes de un partido', () => {
  assert.deepEqual(parseLeader('[[Nikola Jokić]] (25)'), { nombres: ['Nikola Jokić'], valor: 25 });
  assert.deepEqual(parseLeader("''{{tooltip|Tied|Gordon, Jokić}}'' (9)"), { nombres: ['Gordon', 'Jokić'], valor: 9 });
});

test('calendario de fase regular y perfil de equipo', () => {
  const g = parseGameLog(PAGE);
  assert.equal(g.length, 2);
  assert.deepEqual([g[0].fuera, g[0].rival, g[0].pf, g[1].prorroga], [true, 'Golden State', 120, 1]);
  const t = teamProfile('Denver Nuggets', g);
  assert.deepEqual([t.g, t.p, t.puntosTotales, t.pctProrroga], [1, 1, 234.5, 50]);
  const jok = t.lideres.find((l) => l.nombre === 'Nikola Jokić');
  assert.deepEqual([jok.maxAnotador, jok.maxReboteador, jok.maxAsistente], [1, 2, 2]);
  assert.equal(t.lideres.filter((l) => /Joki/.test(l.nombre)).length, 1);
});
