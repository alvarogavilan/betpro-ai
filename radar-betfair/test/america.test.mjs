// Pruebas del parser es/pt con fragmentos reales de wikitexto (Wikipedia, CC BY-SA 4.0),
// descargados el 2026-11-28 y recortados a unas pocas filas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEsPt, parseScore, cleanTeam } from '../src/parsers/es-pt.mjs';
import { wikitextManyLang } from '../src/wiki-multi-america.mjs';
import { LIGAS_AMERICA, buildLeagueEsPt, resolveName } from '../src/ligas/america.mjs';

// es: Anexo:Tercera División de México 2026-27 (Liga TDP), "Tablas generales / Grupo I".
const TDP = `== Tablas generales ==
=== Grupo I ===
{| style="font-size: 90%; border-collapse:collapse" cellspacing="0" cellpadding="2" border="0" align="center"
! width="40" |<span style="color:#000000">Pos.</span>
! width="250" |<span style="color:#000002">Equipos</span>
! width="40" |<span style="color:#000000">PJ</span>
! width="40" |PG
! width="40" |<span style="color:#000000">PE</span>
! width="40" |<span style="color:#000000">PP</span>
! width="40" |<span style="color:#000000">GF</span>
! width="40" |<span style="color:#000000">GC</span>
! width="40" |<span style="color:#000000">Dif.</span>
! width="40" |<span style="color:#000000">Pts.</span>
! width="40" |Pe
!Por
|- align="center" style="background:#D0FFD0;"
|1.
| align="left" |[[Deportivo Chetumal]]
|9
|4
|4
|1
|11
|5
| 6
|'''20'''
|4
|'''''2.222'''''
|- align="center" style="background:#CFFFFF;"
|2.
| align="left" |[[Cancún Fútbol Club|Boston Cancún F.C.]]
|8
|5
|2
|1
|13
|5
| 8
|'''19'''
|2
|'''''2.375'''''
|- align="center" style="background:#FFFF88;"
|3.
| align="left" |Ejidatarios de Bonfil
|9
|5
|3
|1
|19
|11
| 8
|'''18'''
|0
|'''''2.000'''''
|- align="center" style="background:#CFFFFF;"
|6.
| align="left" |[[Deportiva Venados]] "B"
|9
|3
|4
|2
|9
|7
| 2
|'''16'''
|3
|'''''1.778'''''
|}`;

test('Liga TDP: tabla wiki por grupo', () => {
  const { standings, matches } = parseEsPt(TDP, 'es');
  assert.equal(standings.length, 1);
  assert.equal(standings[0].seccion, 'Grupo I');
  assert.deepEqual(standings[0].equipos[0], { nombre: 'Deportivo Chetumal', pj: 9, g: 4, e: 4, p: 1, gf: 11, gc: 5 });
  assert.equal(standings[0].equipos[1].nombre, 'Boston Cancún F.C.');
  assert.equal(standings[0].equipos[3].nombre, 'Deportiva Venados "B"');
  assert.equal(matches.length, 0);
});

// es: Primera B 2026 (Colombia), {{#invoke:Football table}} con parámetros en español.
const COL = `== Torneo Apertura ==
==== Clasificación ====
{{#invoke:Football table|main|estilo=WDL
|actualizado=completo
|fuente=Dimayor.<ref name="Dimayor">{{Cita web |url=https://dimayor.com.co/torneo-betplay-dimayor/ |título=Dimayor |fechaacceso=23 de diciembre de 2025}}</ref>
|nombre_ATL=[[Atlético Fútbol Club|Atlético F. C.]]
|nombre_BAR='''[[Barranquilla Fútbol Club|Barranquilla F. C.]]'''
|nombre_INT='''[[Inter de Palmira]]'''
|nombre_MAG='''[[Unión Magdalena]]'''
|ganados_ATL=1 |empates_ATL=6 |perdidos_ATL=8 |gf_ATL=12|gc_ATL=23 <!-- Atlético F. C. -->
|ganados_BAR=6 |empates_BAR=2 |perdidos_BAR=7 |gf_BAR=21|gc_BAR=20 <!-- Barranquilla F. C. -->
|ganados_INT=12|empates_INT=2 |perdidos_INT=1 |gf_INT=29|gc_INT=13 <!-- Inter de Palmira -->
|ganados_MAG=10|empates_MAG=2 |perdidos_MAG=3 |gf_MAG=27|gc_MAG=15 <!-- Unión Magdalena -->
|orden_equipo=INT, MAG, BAR, ATL
|resultado1=CSF |resultado2=CSF
}}
==== Resultados ====
{| class="wikitable collapsible collapsed" style="font-size:90%; text-align: center; width: 100%;"
! colspan="12" align="center" style="with: 100%;" |Fecha 1
|-
! width="150"|Local
! width="75"|Resultado
! width="150"|Visitante
! width="150"|Estadio
! width="95"|Fecha
! width="55"|Hora
! width="100"|Transmisión
|- align="center"
|Barranquilla F. C.
|1 : 2
|bgcolor=#d0e7ff|'''Orsomarso
|Romelio Martínez
|24 de enero
|17:00
|rowspan=3|YouTube Win Sports
|- align="center"
|bgcolor=#d0e7ff|'''Inter de Palmira
|3 : 1
|Patriotas
|Francisco Rivera Escobar
|rowspan=2|25 de enero
|rowspan=2|16:00
|- align="center"
|Independiente Yumbo
|bgcolor=#d0e7ff|'''1 : 1
|Atlético F. C.
|Municipal Raúl Miranda
|}`;

test('Colombia: Football table (es) y lista de partidos con "1 : 2"', () => {
  const { standings, matches } = parseEsPt(COL, 'es');
  assert.equal(standings.length, 1);
  assert.equal(standings[0].seccion, 'Torneo Apertura / Clasificación');
  assert.deepEqual(standings[0].equipos.map((e) => e.nombre), ['Inter de Palmira', 'Unión Magdalena', 'Barranquilla F. C.', 'Atlético F. C.']);
  assert.deepEqual(standings[0].equipos[0], { nombre: 'Inter de Palmira', pj: 15, g: 12, e: 2, p: 1, gf: 29, gc: 13 });
  assert.deepEqual(matches, [
    { local: 'Barranquilla F. C.', visitante: 'Orsomarso', gl: 1, gv: 2 },
    { local: 'Inter de Palmira', visitante: 'Patriotas', gl: 3, gv: 1 },
    { local: 'Independiente Yumbo', visitante: 'Atlético F. C.', gl: 1, gv: 1 },
  ]);
});

// es: Campeonato de Primera Nacional 2026, {{Tabla de posiciones equipo}}, jornada y {{Partido}}.
const PN = `== Zona A ==
=== Tabla de posiciones final ===
{{Tabla de posiciones inicio|ordenable=sí|ancho=200}}
{{Tabla de posiciones equipo|pos=1|g=19|e=9|p=8|gf=53|gc=33|eq=[[Club Deportivo Godoy Cruz Antonio Tomba|Godoy Cruz]]|color=#cfc}}
{{Tabla de posiciones equipo|pos=2|g=19|e=9|p=8|gf=38|gc=31|eq=[[Club Ferro Carril Oeste|Ferro Carril Oeste]]|color=#d0f0c0}}
{{Tabla de posiciones equipo|pos=3|g=18|e=7|p=11|gf=53|gc=37|eq=[[Club Deportivo Morón|Deportivo Morón]]|color=#d0f0c0}}
{{Tabla de posiciones fin}}
== Resultados ==
{|class="wikitable collapsible collapsed" style="font-size: 95%; margin: 5px auto; text-align: center; width: 100%;"
!colspan=6|Fecha 1
|-
!colspan=6|Zona A
|-
!width=21%|Local
!width=10%|Resultado
!width=21%|Visitante
!width=26%|Estadio
!width=14%|Fecha
!width=8%|Hora
|-
|bgcolor=#d0e7ff|'''San Miguel
|1 - 0
|Central Norte (S)
|Malvinas Argentinas
|rowspan=2|13 de febrero
|17:00
|-
|Godoy Cruz
|bgcolor=#d0e7ff|'''1 - 1
|Ciudad de Bolívar
|Feliciano Gambarte
|21:30
|-
|San Telmo
|0 - 2
|bgcolor=#d0e7ff|'''Ferro Carril Oeste
|Doctor Osvaldo Baletto
|}
== Final ==
{{Partido
|local           = '''Godoy Cruz'''
|resultado       = 3:1''' (2:1)
|visita          = Tristán Suárez
|fecha           = 15 de noviembre, 17:00
|goleslocal      = [[Esteban Burgos|Burgos]] {{gol|12|pen.}}<br />[[Axel Rodríguez|Rodríguez]] {{gol|32}}
}}`;

test('Primera Nacional: Tabla de posiciones equipo, jornada con rowspan y caja Partido con descanso', () => {
  const { standings, matches } = parseEsPt(PN, 'es');
  assert.equal(standings.length, 1);
  assert.equal(standings[0].seccion, 'Zona A / Tabla de posiciones final');
  assert.deepEqual(standings[0].equipos[0], { nombre: 'Godoy Cruz', pj: 36, g: 19, e: 9, p: 8, gf: 53, gc: 33 });
  assert.equal(matches.length, 4);
  assert.deepEqual(matches.find((m) => m.visitante === 'Tristán Suárez'), { local: 'Godoy Cruz', visitante: 'Tristán Suárez', gl: 3, gv: 1, ht: [2, 1] });
  assert.ok(matches.some((m) => m.local === 'San Telmo' && m.visitante === 'Ferro Carril Oeste' && m.gl === 0 && m.gv === 2));
  assert.ok(!matches.some((m) => m.local === 'Central Norte (S)' || /\d/.test(m.visitante)));
});

// pt: Campeonato Brasileiro de Futebol de 2026 - Série B ({{#invoke:sports results}} con {{Futebol X}})
// y Predefinição:Tabela do Campeonato Brasileiro da Série D de 2026 - Grupo A1 (team1=... y show_matches).
const PT = `== Confrontos ==
{{#invoke:sports results|main
|matches_style = FBR
|team1=AMM |team2=ATH |team3=ATG
|name_AMM={{Futebol América-MG}}
|name_ATH={{Futebol Athletic}}
|name_ATG={{Futebol Atlético-GO}}
|match_AMM_ATH=1–3
|match_AMM_ATG=1–2
|match_ATH_AMM=1–1
|match_ATG_ATH=0–0
|match_ATG_AMM=[[Clássico|2–0]]
}}
=== Grupo A1 ===
{{#invoke:Sports table|main
|style        =WDL
|show_matches =true
|team1=MNA |team2=NAM |team3=SRR |team4=GAS
|name_GAS={{Futebol GAS|estado=antes}}
|name_MNA={{Futebol Manauara|estado=antes}}
|name_NAM={{Futebol Nacional-AM|estado=antes}}
|name_SRR={{Futebol São Raimundo-RR|estado=antes}}
|win_GAS=1 |draw_GAS=2 |loss_GAS=7 |gf_GAS=8 |ga_GAS=17<!-- GAS -->
|win_MNA=6 |draw_MNA=4 |loss_MNA=0 |gf_MNA=13|ga_MNA=5 <!-- Manauara -->
|win_NAM=6 |draw_NAM=2 |loss_NAM=2 |gf_NAM=15|ga_NAM=9 <!-- Nacional-AM -->
|win_SRR=3 |draw_SRR=4 |loss_SRR=3 |gf_SRR=10|ga_SRR=7 <!-- São Raimundo-RR -->
|match_GAS_MNA=1–2
}}
=== Hat-tricks ===
{|class="wikitable"
|-
! Jogador !! Clube !! Adversário !! Placar !! Data
|-
| {{BRAb}} Adriano Pardal || {{Futebol Juazeirense}} || {{Futebol CSE}} || align="center"|3–1 ({{tooltip|C|Em casa}}) || 4 de abril
|}`;

test('pt: sports results / Sports table con {{Futebol X}} y sin contar tablas de hat-tricks', () => {
  const { standings, matches } = parseEsPt(PT, 'pt');
  assert.equal(standings.length, 1);
  assert.equal(standings[0].seccion, 'Grupo A1');
  assert.deepEqual(standings[0].equipos.map((e) => e.nombre), ['Manauara', 'Nacional-AM', 'São Raimundo-RR', 'GAS']);
  assert.deepEqual(standings[0].equipos[3], { nombre: 'GAS', pj: 10, g: 1, e: 2, p: 7, gf: 8, gc: 17 });
  assert.equal(matches.length, 6);
  assert.ok(matches.some((m) => m.local === 'Atlético-GO' && m.visitante === 'América-MG' && m.gl === 2 && m.gv === 0));
  assert.ok(matches.some((m) => m.local === 'GAS' && m.visitante === 'Manauara'));
  assert.ok(!matches.some((m) => m.local === 'Juazeirense'));
});

test('marcadores y nombres', () => {
  assert.deepEqual(parseScore('2 - 1'), { gl: 2, gv: 1 });
  assert.equal(parseScore('17:00'), null);
  assert.deepEqual(parseScore("3:1''' (2:1)", { colon: true }), { gl: 3, gv: 1, ht: [2, 1] });
  assert.equal(parseScore('13 de febrero'), null);
  assert.equal(cleanTeam("'''[[Archivo:x.svg|20x20px]] [[Saltillo Soccer Fútbol Club|Saltillo Soccer F. C.]]'''"), 'Saltillo Soccer F. C.');
  assert.equal(resolveName('Saltillo Soccer', ['Saltillo Soccer F. C.', 'Saltillo F. C.']), 'Saltillo Soccer F. C.');
  assert.equal(resolveName('Univ. César Vallejo', ['Universidad César Vallejo', 'Universidad San Martín']), 'Universidad César Vallejo');
});

test('buildLeagueEsPt: perfiles con el formato de buildLeague', () => {
  const l = buildLeagueEsPt('Colombia - Primera B', 'Primera B 2026 (Colombia)', 'es', parseEsPt(COL, 'es'));
  assert.equal(l.fuente, 'https://es.wikipedia.org/wiki/Primera_B_2026_(Colombia)');
  const inter = l.equipos.find((e) => e.nombre === 'Inter de Palmira');
  assert.equal(inter.pos, 1);
  assert.equal(inter.grupo, 'Torneo Apertura / Clasificación');
  // Solo 3 partidos frente a 30 jugados según la tabla: no son representativos y se ignoran.
  assert.equal(l.conResultados, false);
  assert.equal(l.partidos, 30);
});

test('LIGAS_AMERICA: [liga, título, idioma]', () => {
  assert.ok(LIGAS_AMERICA.length >= 15);
  for (const [liga, title, lang] of LIGAS_AMERICA) {
    assert.match(liga, / - /);
    assert.ok(title.length > 5);
    assert.ok(['es', 'pt', 'en'].includes(lang));
  }
  assert.ok(LIGAS_AMERICA.some(([l]) => l === 'México - Liga TDP'));
});

test('wikitextManyLang: wiki por idioma, redirecciones y 429 con retry-after', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (calls.length === 1) return { status: 429, headers: { get: () => '0' }, json: async () => ({}) };
    return {
      status: 200, headers: { get: () => null },
      json: async () => ({ query: {
        redirects: [{ from: 'Primera B de Chile 2026', to: 'Liga de Ascenso de Chile 2026' }],
        pages: [
          { title: 'Liga de Ascenso de Chile 2026', revisions: [{ slots: { main: { content: 'texto' } } }] },
          { title: 'No existe 2026', missing: true },
        ] } }),
    };
  };
  const m = await wikitextManyLang('es', ['Primera B de Chile 2026', 'No existe 2026'], fetchImpl, { pause: 0, retryPad: 0 });
  assert.ok(calls[0].startsWith('https://es.wikipedia.org/w/api.php?'));
  assert.equal(calls.length, 2);
  assert.deepEqual(m.get('Primera B de Chile 2026'), { title: 'Liga de Ascenso de Chile 2026', text: 'texto' });
  assert.equal(m.has('No existe 2026'), false);
});

// en: Template:2026 MLS Next Pro Eastern Conference table (style=WL OT: empate + penaltis).
const MLSNP = `{{#invoke:Sports table|main|style=WL OT
|team_order= CRN, CFC, AT2
|group_AT2={{abbr|SE|Southeast}} |win_AT2=14|OTwin_AT2=1 |OTloss_AT2=4 |loss_AT2=9 |gf_AT2=62|ga_AT2=46|status_AT2= <!-- Atlanta United 2 -->
|group_CFC={{abbr|SE|Southeast}} |win_CFC=15|OTwin_CFC=4 |OTloss_CFC=3 |loss_CFC=6 |gf_CFC=56|ga_CFC=39|status_CFC=C <!-- Chattanooga FC -->
|group_CRN={{abbr|SE|Southeast}} |win_CRN=15|OTwin_CRN=5 |OTloss_CRN=3 |loss_CRN=5 |gf_CRN=67|ga_CRN=39
|name_AT2=[[Atlanta United 2]]
|name_CFC=[[Chattanooga FC]]
|name_CRN=[[Crown Legacy FC]]
}}`;

test('MLS Next Pro: OTwin/OTloss cuentan como empates a los 90 minutos', () => {
  const { standings } = parseEsPt(MLSNP, 'en');
  assert.deepEqual(standings[0].equipos[2], { nombre: 'Atlanta United 2', pj: 28, g: 14, e: 5, p: 9, gf: 62, gc: 46 });
  assert.equal(standings[0].equipos[0].nombre, 'Crown Legacy FC');
});
