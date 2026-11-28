import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGoalMinutes, minuteProfiles, minutesFrom, teamMatcher, leagueMatches, clubDeTitulo } from '../src/minutos.mjs';
import { FUENTES_MINUTOS, TEMPORADAS_MINUTOS } from '../src/ligas/minutos-fuentes.mjs';

// en.wikipedia, "2026–27 Raith Rovers F.C. season" (Scottish Championship, CC BY-SA 4.0).
const RAITH = `===Friendlies===
{{football box collapsible
|date =11 July 2026
|score =3–0
|team1 = Raith Rovers
|team2 = Some XI
|goals1 = A {{goal|10}} B {{goal|20}} C {{goal|30}}
}}
===Scottish Championship===
{{football box collapsible
|result  =D
|nobars =1
|date =1 August 2026
|time =15:00
|round =[[2026–27 Scottish Championship|1]]
|score =1–1
|team1 = Raith Rovers
|team2 = [[Stenhousemuir F.C.|Stenhousemuir]]
|goals1 = [[Paul McMullan (footballer, born 1996)|McMullan]] {{goal|19}}
|goals2 = Hodgkiss {{goal|30}}
|stadium =[[Stark's Park]]
}}
{{football box collapsible
|result  =W
|date =8 August 2026
|round =[[2026–27 Scottish Championship|2]]
|score =1–2
|team1 = [[Queen's Park F.C.|Queen's Park]]
|team2 = Raith Rovers
|goals1 = McLean {{goal|77}}
|goals2 = [[Charlie Telfer|Telfer]] {{goal|39}}<br />[[Anton Dowds|Dowds]] {{goal|58|pen.}}
}}
{{football box collapsible
|result  =W
|date =22 August 2026
|round =[[2026–27 Scottish Championship|3]]
|score =2–0
|team1 = Raith Rovers
|team2 = [[Ayr United F.C.|Ayr United]]
|goals1 = [[Anton Dowds|Dowds]] {{goal|8||15}}
|goals2 =
}}
<!--{{football box collapsible
|date =29 August 2026
|score =9–9
|team1 = Raith Rovers
|team2 = Ayr United
}}-->`;

// en.wikipedia, "2026 Indy Eleven season" (USL Championship): minuto "90'+4", tarjetas que no son goles.
const INDY = `{{football box collapsible|date=July 4|round=13|score=2–0|team1=Indy Eleven|goals1=* [[Aodhan Quinn|Quinn]] {{yel|36}}
* [[Josh O'Brien|O'Brien]] {{goal|82}}
* [[Bruno Rendón|Rendón]] {{goal|90'+4}}|team2=[[Charleston Battery]]|goals2=* [[Jeremy Kelly|Kelly]] {{yel|18}}
* [[Graham Smith (soccer, born 1995)|Smith]] {{sentoff|0|68}}|result=W}}`;

// es.wikipedia, "Campeonato de Primera C 2026 (Argentina)" y "Tercera División A de Chile 2026": {{Partidos}} / {{Partido}}.
const ES = `{{Partidos
|local       = Luján
|resultado   = 3:0 {{sin negrita|(2:0)}}
|visita      = Berazategui
|global      = 3:0
|fecha       = 25 de octubre, 15:00
|goleslocal  = [[Tomás Dopazo|Dopazo]] {{gol|26}}<br>[[Eladio Ramos|Ramos]] {{gol|45+3}}<br>[[Enzo Oviedo|Oviedo]] {{gol|84}}
|golesvisita =
}}
{{Partido
| local = [[Club Social Deportivo y Cultural Malleco Unido|Malleco Unido]]
| resultado = 2:1 {{sin negrita|(1:1)}}
| visita = [[Club Deportivo y Social Naval de Talcahuano|Naval]]
| goleslocal = Zúñiga {{gol|16|pen.}}<br />Oreste {{gol|48}}
| golesvisita = {{gol|34}} Villablanca
| penaltis1 = Navarro {{pengol}}<br />Aravena {{pengol}}
| penaltis2 = {{pengol}} Múñoz<br />{{penfallo}} Villablanca
| resultado penalti = 4:2
}}`;

test('minutos: formatos de plantilla y de texto', () => {
  assert.deepEqual(minutesFrom('Dowds {{goal|8||15}}'), [8, 15]);
  assert.deepEqual(minutesFrom('X {{goal|45+2}} Y {{goal|90+3|pen.}}'), [45, 90]);
  assert.deepEqual(minutesFrom("Smith 23', 45+1' {{sentoff|0|68}} {{yel|36}}"), [23, 45]);
  assert.deepEqual(minutesFrom("{{goal|90'+4}}"), [90]);
  assert.deepEqual(minutesFrom('{{pengol}} Múñoz'), []);
});

test('parseGoalMinutes: Football box (en) con descanso derivado', () => {
  const ms = parseGoalMinutes(RAITH);
  assert.equal(ms.length, 4); // el comentado <!-- --> no cuenta
  const [amistoso, j1, j2, j3] = ms;
  assert.match(amistoso.seccion, /Friendlies/);
  assert.deepEqual([j1.local, j1.visitante, j1.gl, j1.gv], ['Raith Rovers', 'Stenhousemuir', 1, 1]);
  assert.deepEqual([j1.htLocal, j1.htVisitante, j1.completo], [1, 1, true]);
  assert.deepEqual([j2.minutosLocal, j2.minutosVisitante, j2.htLocal, j2.htVisitante], [[77], [39, 58], 0, 1]);
  assert.deepEqual([j3.minutosLocal, j3.htLocal, j3.fecha], [[8, 15], 2, '2026-08-22']);
  const [indy] = parseGoalMinutes(INDY);
  assert.deepEqual([indy.minutosLocal, indy.minutosVisitante, indy.completo, indy.fecha], [[82, 90], [], true, '????-07-04']);
});

test('parseGoalMinutes: Partido / Partidos (es) y contraste con el descanso publicado', () => {
  const [lujan, malleco] = parseGoalMinutes(ES);
  assert.deepEqual([lujan.local, lujan.gl, lujan.gv, lujan.minutosLocal, lujan.htLocal, lujan.completo], ['Luján', 3, 0, [26, 45, 84], 2, true]);
  assert.deepEqual([malleco.local, malleco.visitante, malleco.htLocal, malleco.htVisitante, malleco.completo], ['Malleco Unido', 'Naval', 1, 1, true]);
  assert.equal(malleco.eliminatoria, true); // tanda de penaltis: fuera de los partidos de liga
  // Si los minutos no cuadran con el marcador, el partido queda marcado como incompleto.
  const [roto] = parseGoalMinutes('{{Partido|local=A|resultado=2:0|visita=B|goleslocal=X {{gol|10}}}}');
  assert.equal(roto.completo, false);
});

test('minuteProfiles: % gol 1ª parte, goles por mitad y tramos', () => {
  const ms = parseGoalMinutes(RAITH).slice(1);
  const p = minuteProfiles(ms);
  const raith = p.get('Raith Rovers');
  assert.equal(raith.pj, 3);
  assert.equal(raith.pctGol1T, 100);
  assert.equal(raith.gf1T, 1.33);    // a favor antes del descanso: 19, 39, 8, 15
  assert.equal(raith.gc1T, 0.33);    // 30
  assert.equal(raith.gf2T, 0.33);    // 58
  assert.equal(raith.gc2T, 0.33);    // 77
  assert.deepEqual(raith.tramos, { '0-15': 2, '16-30': 2, '31-45+': 1, '46-60': 1, '61-75': 0, '76-90+': 1 });
  assert.equal(p.get('Ayr United').pctGol1T, 100);
  // Los incompletos no cuentan.
  assert.equal(minuteProfiles(parseGoalMinutes('{{Partido|local=A|resultado=2:0|visita=B|goleslocal=X {{gol|10}}}}')).size, 0);
});

test('liga: filtro por equipos de la clasificación, sin amistosos ni duplicados', () => {
  const nombres = ['Raith Rovers', 'Stenhousemuir', "Queen's Park", 'Ayr United', 'Dundee United', 'Dundee', 'Inverness Caledonian Thistle'];
  const f = teamMatcher(nombres);
  assert.equal(f('Ayr Utd'), 'Ayr United');
  assert.equal(f('Inverness CT'), 'Inverness Caledonian Thistle');
  assert.equal(f('Dundee'), 'Dundee');
  assert.equal(f('Dundee Utd'), 'Dundee United');
  assert.equal(f('Stenhousemuir F.C.'), 'Stenhousemuir');
  assert.equal(f('Celtic'), null);
  assert.equal(teamMatcher(['Philadelphia Union II'])('Philadelphia Union'), null); // filial != primer equipo
  assert.equal(clubDeTitulo('2026–27 Raith Rovers F.C. season'), 'Raith Rovers F.C.');
  const page = { title: '2026–27 Raith Rovers F.C. season', text: RAITH };
  const ms = leagueMatches([page, { ...page, title: '2026–27 Ayr United F.C. season' }], { nombres });
  assert.equal(ms.length, 3);
});

test('fuentes de minutos bien formadas', () => {
  assert.ok(FUENTES_MINUTOS.length > 20);
  for (const r of FUENTES_MINUTOS) { assert.equal(r.length, 3); assert.ok(['en', 'es', 'pt', 'de', 'nl'].includes(r[2])); }
  for (const liga of Object.keys(TEMPORADAS_MINUTOS)) assert.ok(FUENTES_MINUTOS.some((r) => r[0] === liga));
});
