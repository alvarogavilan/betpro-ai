import test from 'node:test';
import assert from 'node:assert/strict';
import { parseResto, buildLeagueResto, cleanName, score } from '../src/parsers/en-resto.mjs';
import { LIGAS_EUROPA_RESTO } from '../src/ligas/europa-resto.mjs';

// Liga a cuatro vueltas (match1_/match2_), equipos con |team1=, nombres distintos en tabla y resultados.
const MULTI = `{{#invoke:Sports table|main|style=WDL
|team_order=LEV, FLO, KAL, TAM
|name_LEV=[[FCI Levadia Tallinn|Levadia]]
|name_FLO={{nowrap|[[FC Flora|Flora]]}}{{efn|name=x|Nota con [[enlace]].}}
|name_KAL=[[Nõmme Kalju FC|Nõmme Kalju]]<ref>cita</ref>
|name_TAM=[[Tartu JK Tammeka|Tammeka]]
|win_LEV=2 |draw_LEV=1 |loss_LEV=0 |gf_LEV=7 |ga_LEV=2
|win_FLO=1 |draw_FLO=1 |loss_FLO=1 |gf_FLO=3 |ga_FLO=4
|win_KAL=1 |draw_KAL=0 |loss_KAL=1 |gf_KAL=2 |ga_KAL=4
|win_TAM=0 |draw_TAM=0 |loss_TAM=2 |gf_TAM=1 |ga_TAM=3
}}
{{#invoke:sports results|main|legs=2
|team1=LEV |team2=FLO |team3=KAL |team4=TAM
|name_LEV=FCI Levadia |name_FLO=FC Flora |name_KAL=Kalju |name_TAM=Tammeka
|match1_LEV_FLO=4–0
|match2_LEV_FLO=[[Derby|1–1]]
|match1_KAL_LEV=0–2
|match1_FLO_KAL=2–1 <sup>a</sup>
|match1_TAM_KAL=1–2
|match2_TAM_KAL=15 Mar
|match1_TAM_FLO=a
|match1_FLO_TAM=2026-03-01
|match1_LEV_TAM_note=Partido aplazado 1–0
}}`;

// Dos grupos que reutilizan los mismos códigos (BAR) para equipos distintos.
const GRUPOS = `{{#invoke:Sports table|main|section=Group 1
|team_order=BAR, AAA, BBB, CCC
|name_BAR=Barco |name_AAA=Alfa |name_BBB=Beta |name_CCC=Gamma
|win_BAR=1|draw_BAR=0|loss_BAR=0|gf_BAR=2|ga_BAR=0
|win_AAA=0|draw_AAA=0|loss_AAA=1|gf_AAA=0|ga_AAA=2
|win_BBB=0|draw_BBB=1|loss_BBB=0|gf_BBB=1|ga_BBB=1
|win_CCC=0|draw_CCC=1|loss_CCC=0|gf_CCC=1|ga_CCC=1
}}
{{#invoke:Sports table|main|section=Group 2
|team_order=BAR, DDD, EEE, FFF
|name_BAR=Barcelona B |name_DDD=Delta |name_EEE=Épsilon |name_FFF=Zeta
|win_BAR=0|draw_BAR=0|loss_BAR=1|gf_BAR=0|ga_BAR=3
|win_DDD=1|draw_DDD=0|loss_DDD=0|gf_DDD=3|ga_DDD=0
|win_EEE=0|draw_EEE=0|loss_EEE=0|gf_EEE=0|ga_EEE=0
|win_FFF=0|draw_FFF=0|loss_FFF=0|gf_FFF=0|ga_FFF=0
}}`;

// Tabla autogenerada sin team_order (estilo A-League): los equipos salen de |name_X=.
const AUTO = `{{#invoke:sports table|main|style=WDL|auto_generate_standings=y|legs=2
|name_ADL=[[Adelaide United FC|Adelaide United]]
|name_AKL=[[Auckland FC]]
|name_BRI=[[Brisbane Roar FC|Brisbane Roar]]
|name_WSW={{nowrap|[[Western Sydney Wanderers FC|Western Sydney Wanderers]]}}
|match1_ADL_AKL=1 May
|match1_ADL_BRI=[[The Original Rivalry|2–2]]
|match1_WSW_ADL=3–1
|match2_WSW_ADL=0–0
}}`;

test('cleanName: plantillas anidadas, notas y referencias', () => {
  assert.equal(cleanName('{{nowrap|[[AS Saint-Étienne|Saint-Étienne]]}}'), 'Saint-Étienne');
  assert.equal(cleanName('[[CSM Slatina (football)|Slatina]]{{efn|name=NoPromotion|Texto [[x|y]].}}'), 'Slatina');
  assert.equal(cleanName('[[Nõmme Kalju FC|Nõmme Kalju]]<ref name="a">{{cite web|url=x}}</ref>'), 'Nõmme Kalju');
  assert.equal(cleanName("'''[[Sydney FC]]''' (C)"), 'Sydney FC');
});

test('score: marcadores válidos y descartes', () => {
  assert.deepEqual(score('2–1'), [2, 1]);
  assert.deepEqual(score('[[Eternal derby (Croatia)|2–1]]'), [2, 1]);
  assert.deepEqual(score('5–0 <sup>a</sup>'), [5, 0]);
  assert.deepEqual(score('4-2'), [4, 2]);
  for (const v of ['', 'a', '15 Mar', '2026-03-01', 'null', '[[Derby|a]]']) assert.equal(score(v), null, v);
});

test('parseResto: varias vueltas, team1= y nombres de la clasificación', () => {
  const { standings, matches } = parseResto(MULTI);
  assert.equal(standings.length, 1);
  assert.deepEqual(standings[0].equipos.map((e) => e.nombre), ['Levadia', 'Flora', 'Nõmme Kalju', 'Tammeka']);
  assert.deepEqual(standings[0].equipos[0], { nombre: 'Levadia', pj: 3, g: 2, e: 1, p: 0, gf: 7, gc: 2, pts: 7, pos: 1 });
  assert.equal(matches.length, 5); // dos vueltas LEV-FLO, sin fechas ni "a" ni notas
  assert.deepEqual(matches.filter((m) => m.local === 'Levadia' && m.visitante === 'Flora').map((m) => [m.gl, m.gv]), [[4, 0], [1, 1]]);
  assert.ok(matches.every((m) => ['Levadia', 'Flora', 'Nõmme Kalju', 'Tammeka'].includes(m.local)));
});

test('parseResto: códigos repetidos entre grupos no mezclan equipos', () => {
  const { standings } = parseResto(GRUPOS);
  assert.deepEqual(standings.map((s) => s.seccion), ['Group 1', 'Group 2']);
  assert.equal(standings[0].equipos[0].nombre, 'Barco');
  assert.ok(standings[1].equipos.some((e) => e.nombre === 'Barcelona B'));
});

test('parseResto: tabla autogenerada sin team_order', () => {
  const { standings, matches } = parseResto(AUTO);
  assert.equal(matches.length, 3);
  const wsw = standings[0].equipos.find((e) => e.nombre === 'Western Sydney Wanderers');
  assert.deepEqual([wsw.pj, wsw.g, wsw.e, wsw.gf, wsw.gc, wsw.pos], [2, 1, 1, 3, 1, 1]);
});

test('buildLeagueResto: formato de buildLeague con todas las vueltas', () => {
  const l = buildLeagueResto('Estonia - Meistriliiga', '2026 Meistriliiga', MULTI);
  assert.equal(l.partidos, 5);
  assert.equal(l.conResultados, true);
  assert.equal(l.golesPorPartido, 2.8); // (4+0 + 1+1 + 0+2 + 2+1 + 1+2) / 5
  assert.equal(l.pctMas25, 60);
  assert.equal(l.equipos.length, 4);
  const lev = l.equipos.find((e) => e.nombre === 'Levadia');
  assert.deepEqual([lev.pos, lev.pj, lev.gf, lev.gc], [1, 3, 7, 2]);
  assert.deepEqual(lev.casa, { pj: 2, gf: 5, gc: 1 });
  assert.deepEqual(lev.fuera, { pj: 1, gf: 2, gc: 0 });
  assert.equal(lev.pctPorteriaCero, 67);
  const g = buildLeagueResto('España - Tercera Federación', 'x', GRUPOS);
  assert.equal(g.equipos.length, 6); // los equipos con 0 partidos se descartan, como en buildLeague
  assert.equal(g.conResultados, false);
  assert.equal(g.equipos.find((e) => e.nombre === 'Barco').grupo, 'Group 1');
  assert.match(buildLeagueResto('x', 'Liga 3 2026-27', GRUPOS, { lang: 'pt' }).fuente, /^https:\/\/pt\.wikipedia\.org\/wiki\/Liga_3_2026-27$/);
});

test('LIGAS_EUROPA_RESTO: formato [liga, título, idioma] sin duplicados', () => {
  assert.ok(LIGAS_EUROPA_RESTO.length >= 50);
  for (const [liga, titulo, lang] of LIGAS_EUROPA_RESTO) {
    assert.match(liga, /^[^-]+ - .+/);
    assert.match(titulo, /^2026(–27)? /);
    assert.ok(['en', 'es', 'pt'].includes(lang));
  }
  assert.equal(new Set(LIGAS_EUROPA_RESTO.map(([, t]) => t)).size, LIGAS_EUROPA_RESTO.length);
});
