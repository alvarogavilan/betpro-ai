import test from 'node:test';
import assert from 'node:assert/strict';
import { parseExtra, buildLeagueExtra, score } from '../src/parsers/en-extra.mjs';
import { LIGAS_REINO_UNIDO } from '../src/ligas/reino-unido.mjs';

// Fragmentos reales (recortados) de páginas de Wikipedia 2026–27 / 2026.

const WESTERN = `==Premier Division==
===League table===
{{#invoke:sports table|main|style=WDL
|res_col_header=PQR
|team1=POR|name_POR=[[Portishead Town F.C.|Portishead Town]]
|team2=CLE|name_CLE=[[Clevedon Town F.C.|Clevedon Town]]
|team3=BRW|name_BRW=[[Bridgwater United F.C.|Bridgwater United]]
|team4=NEW|name_NEW=[[Newquay A.F.C.|Newquay]]
|win_BRW=13|draw_BRW=2|loss_BRW=4|gf_BRW=51|ga_BRW=27
|win_CLE=15|draw_CLE=0|loss_CLE=3|gf_CLE=54|ga_CLE=12
|win_NEW=12|draw_NEW=3|loss_NEW=4|gf_NEW=46|ga_NEW=17
|win_POR=15|draw_POR=1|loss_POR=1|gf_POR=82|ga_POR=13
}}`;

const HIGHLAND = `{{#invoke:Sports table|main|style=WDL
|section=League table
|auto_generate_standings=yes
|show_matches=below_level3
|name_BAN=[[Banks o' Dee F.C.|Banks o' Dee]]
|name_BRO=[[Brora Rangers F.C.|Brora Rangers]]
|name_BUC=[[Buckie Thistle F.C.|Buckie Thistle]]
|name_CLA=[[Clachnacuddin F.C.|Clachnacuddin]]
|match_BAN_BRO=
|match_BAN_BUC=
|match_BAN_CLA=4–0
|match_BRO_BAN=4–2
|match_BRO_BUC=
|match_BRO_CLA=
|match_BUC_BAN=7–2
|match_BUC_BRO=2–2
|match_BUC_CLA=
|match_CLA_BAN=
|match_CLA_BRO=3–3
|match_CLA_BUC=3–0
}}`;

const LOI = `===Results===
{{#invoke:sports results|main
|matches_style=FBR
|legs=2 |solid_cell=grey |multirowlegs = y
|team_order=BOH, DER, DRO
|name_BOH=[[Bohemian F.C.|Bohemians]]
|name_DER={{nowrap|[[Derry City F.C.|Derry City]]}}
|name_DRO=[[Drogheda United F.C.|Drogheda United]]
|match1_BOH_DER= 1–1
|match1_BOH_DRO= [[Bohemians–Drogheda rivalry|2–1]]
|match1_DER_BOH= 0-1
|match1_DRO_BOH= 0–0
|match2_BOH_DER= 5-3
|match2_BOH_DRO= {{small|20 Dec}}
|match2_DER_BOH= 4-1
|match2_DRO_BOH= 0-2
}}`;

test('tabla con |team1=... y W/D/L', () => {
  const { standings } = parseExtra(WESTERN);
  assert.equal(standings.length, 1);
  assert.equal(standings[0].seccion, 'Premier Division'); // tomado del título == ... ==
  const por = standings[0].equipos.find((e) => e.nombre === 'Portishead Town');
  assert.deepEqual(por, { nombre: 'Portishead Town', pj: 17, g: 15, e: 1, p: 1, gf: 82, gc: 13 });
});

test('auto_generate_standings: clasificación desde los resultados del bloque', () => {
  const { standings, matches } = parseExtra(HIGHLAND);
  assert.equal(matches.length, 6);
  const buc = standings[0].equipos.find((e) => e.nombre === 'Buckie Thistle');
  assert.deepEqual(buc, { nombre: 'Buckie Thistle', pj: 3, g: 1, e: 1, p: 1, gf: 9, gc: 7 });
});

test('resultados a dos vueltas (match1_/match2_) sin perder la vuelta y con nombres {{nowrap|[[..|..]]}}', () => {
  const { matches } = parseExtra(LOI);
  assert.equal(matches.length, 7); // 8 celdas, una es una fecha
  assert.equal(matches.filter((m) => m.local === 'Bohemians' && m.visitante === 'Derry City').length, 2);
  assert.ok(matches.some((m) => m.local === 'Derry City' && m.gl === 4 && m.gv === 1));
  assert.ok(!matches.some((m) => /\]\]/.test(m.local)));
  const l = buildLeagueExtra('Irlanda - Premier Division', '2026 League of Ireland Premier Division', LOI);
  assert.equal(l.partidos, 7);
  assert.equal(l.equipos.length, 3);
  assert.equal(l.golesPorPartido, +((2 + 3 + 1 + 0 + 8 + 5 + 2) / 7).toFixed(2));
  assert.ok(l.fuente.startsWith('https://en.wikipedia.org/wiki/'));
});

test('score ignora fechas y aplazados', () => {
  assert.deepEqual(score('[[Old Firm|0–1]]'), [0, 1]);
  assert.deepEqual(score('3–0{{efn|Awarded 1–2}}'), [3, 0]);
  assert.equal(score('{{small|20 Dec}}'), null);
  assert.equal(score('P–P'), null);
  assert.equal(score(''), null);
});

test('lista de ligas bien formada', () => {
  assert.ok(LIGAS_REINO_UNIDO.length >= 30);
  for (const l of LIGAS_REINO_UNIDO) {
    assert.equal(l.length, 3);
    assert.match(l[0], / - /);
    assert.equal(l[2], 'en');
  }
  assert.equal(new Set(LIGAS_REINO_UNIDO.map((l) => l[1])).size, LIGAS_REINO_UNIDO.length);
});
