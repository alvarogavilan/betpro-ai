// Pruebas del parser nl/de con fragmentos reales de wikitext (Wikipedia, CC BY-SA 4.0), descargados el 2026-11-28.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNlDe, buildLeagueNlDe, sliceSection } from '../src/parsers/nl-de.mjs';
import { LIGAS_CENTRO_EUROPA } from '../src/ligas/centro-europa.mjs';
import { wikitextManyLang } from '../src/wiki-multi.mjs';

// de.wikipedia: Fußball-Hessenliga 2026/27 (cabecera y primeras filas de la tabla)
const HESSENLIGA = "{{Fußballtabelle/Kopf|nosort=|Extra1=Anm.}}\n{{Fußballtabelle/Zeile |Farbe=ccffcc |Rang= 1  |S=13|U= 3|N= 3|ET=51|GT=13|Verein= [[TSV Eintracht Stadtallendorf]]}}  || {{Gestiegen}}\n{{Fußballtabelle/Zeile |Farbe=ccccff |Rang= 2  |S=12|U= 3|N= 4|ET=50|GT=29|Verein= [[SV Unter-Flockenbach]] (N)}}  || ({{Gestiegen}})\n{{Fußballtabelle/Zeile |Farbe=ffffff |Rang= 3  |S=11|U= 3|N= 5|ET=45|GT=29|Verein= [[Türk Gücü Friedberg]]}}\n{{Fußballtabelle/Zeile |Farbe=ffffff |Rang= 4  |S= 9|U= 4|N= 6|ET=42|GT=22|Verein= [[SV Darmstadt 98 II]]{{FN|U23}}}}\n{{Fußballtabelle/Ende}}\n";
// de.wikipedia: Challenge League 2026/27, Kreuztabelle (Spieltage 1–18)
const CHALLENGE_KREUZ = "{| class=\"wikitable\" style=\"text-align:center;\"\n|-\n! Spieltage 1–18\n| [[Datei:FC Aarau.svg|20px|FC Aarau]]\n| [[Datei:Étoile Carouge FC 2023 Logo.svg|20x20px|Étoile Carouge FC]]\n| [[Datei:SC Kriens Logo.svg|22px|SC Kriens]]\n| [[Datei:SLO Logo.png|20px|FC Stade Lausanne-Ouchy]]\n| [[Datei:Neuchatel Xamax logo 2022.png|22px|Neuchâtel Xamax]]\n| [[Datei:Stade Nyonnais FC.svg|22px|Stade Nyonnais]]\n| [[Datei:RapjonLOGO.png|22px|FC Rapperswil-Jona]]\n| [[Datei:Fc Wil.svg|22px|FC Wil]]\n| [[Datei:Logo fc winterthur.svg|22px|FC Winterthur]]\n| [[Datei:Logo Yverdon Sport FC.png|22px|Yverdon Sport FC]]\n|-\n|style=\"text-align: left;\"| [[FC Aarau]]\n|class=\"hintergrundfarbe5\"|\n| 1:2 <!-- Étoile Carouge -->\n| 2:2 <!-- Kriens -->\n| 1:1 <!-- Lausanne-Ouchy -->\n| 2:1 <!-- Neuchâtel Xamax -->\n| 2:1 <!-- Stade Nyonnais -->\n| 3:2 <!-- Rapperswil -->\n| 0:3 <!-- Wil -->\n| : <!-- Winterthur -->\n| : <!-- Yverdon -->\n|-\n|style=\"text-align: left;\"| [[Étoile Carouge FC]]\n| 3:0 <!-- Aarau -->\n|class=\"hintergrundfarbe5\"|\n| 2:2 <!-- Kriens -->\n| : <!-- Lausanne-Ouchy -->\n| 0:1 <!-- Neuchâtel Xamax -->\n| : <!-- Stade Nyonnais -->\n| 2:1 <!-- Rapperswil -->\n| 1:1 <!-- Wil -->\n| 0:1 <!-- Winterthur -->\n| 0:2 <!-- Yverdon -->\n|-\n|style=\"text-align: left;\"| [[SC Kriens]]\n| : <!-- Aarau -->\n| 4:1 <!-- Étoile Carouge -->\n|class=\"hintergrundfarbe5\"|\n| 0:2 <!-- Lausanne-Ouchy -->\n| : <!-- Neuchâtel Xamax -->\n| 3:0 <!-- Stade Nyonnais -->\n| 1:0 <!-- Rapperswil -->\n| 1:1 <!-- Wil -->\n| 2:0 <!-- Winterthur -->\n| 0:2 <!-- Yverdon -->\n|-\n|style=\"text-align: left;\"| [[FC Stade Lausanne-Ouchy]]\n| : <!-- Aarau -->\n| 3:0 <!-- Étoile Carouge -->\n| 3:1 <!-- Kriens -->\n|class=\"hintergrundfarbe5\"|\n| 0:0 <!-- Neuchâtel Xamax -->\n| 2:0 <!-- Stade Nyonnais -->\n| 2:0 <!-- Rapperswil -->\n| 4:0 <!-- Wil -->\n| : <!-- Winterthur -->\n| 3:2 <!-- Yverdon -->\n|-\n|style=\"text-align: left;\"| [[Neuchâtel Xamax]]\n| 1:3 <!-- Aarau -->\n| 1:0 <!-- Étoile Carouge -->\n| 3:2 <!-- Kriens -->\n| 1:2 <!-- Lausanne-Ouchy -->\n|class=\"hintergrundfarbe5\"|\n| : <!-- Stade Nyonnais -->\n| 0:3 <!-- Rapperswil -->\n| : <!-- Wil -->\n| 3:0 <!-- Winterthur -->\n| 1:2 <!-- Yverdon -->\n|-\n|style=\"text-align: left;\"| [[Stade Nyonnais]]\n| 2:1 <!-- Aarau -->\n| 0:0 <!-- Étoile Carouge -->\n| : <!-- Kriens -->\n| 1:5 <!-- Lausanne-Ouchy -->\n| 1:3 <!-- Neuchâtel Xamax -->\n|class=\"hintergrundfarbe5\"|\n| 1:2 <!-- Rapperswil -->\n| 0:1 <!-- Wil -->\n| 2:2 <!-- Winterthur -->\n| : <!-- Yverdon -->\n|-\n|style=\"text-align: left;\"| [[FC Rapperswil-Jona]]\n| 2:1 <!-- Aarau -->\n| : <!-- Étoile Carouge -->\n| 1:1 <!-- Kriens -->\n| 0:3 <!-- Lausanne-Ouchy -->\n| : <!-- Neuchâtel Xamax -->\n| 1:4 <!-- Stade Nyonnais -->\n|class=\"hintergrundfarbe5\"|\n| 4:5 <!-- Wil -->\n| 0:2 <!-- Winterthur -->\n| 2:0 <!-- Yverdon -->\n|-\n|style=\"text-align: left;\"| [[FC Wil]]\n| 2:2 <!-- Aarau -->\n| : <!-- Étoile Carouge -->\n| 0:2 <!-- Kriens -->\n| : <!-- Lausanne-Ouchy -->\n| 1:2 <!-- Neuchâtel Xamax -->\n| 5:0 <!-- Stade Nyonnais -->\n| 2:2 <!-- Rapperswil -->\n|class=\"hintergrundfarbe5\"|\n| 0:3 <!-- Winterthur -->\n| : <!-- Yverdon -->\n|-\n|style=\"text-align: left;\"| [[FC Winterthur]]\n| 2:1 <!-- Aarau -->\n| 2:2 <!-- Étoile Carouge -->\n| : <!-- Kriens -->\n| 1:1 <!-- Lausanne-Ouchy -->\n| 4:0 <!-- Neuchâtel Xamax -->\n| 4:0 <!-- Stade Nyonnais -->\n| : <!-- Rapperswil -->\n| 5:0 <!-- Wil -->\n|class=\"hintergrundfarbe5\"|\n| 2:2 <!-- Yverdon -->\n|-\n|style=\"text-align: left;\"| [[Yverdon Sport FC]]\n| 2:1 <!-- Aarau -->\n| 1:1 <!-- Étoile Carouge -->\n| 5:2 <!-- Kriens -->\n| 0:0 <!-- Lausanne-Ouchy -->\n| 0:0 <!-- Neuchâtel Xamax -->\n| 4:1 <!-- Stade Nyonnais -->\n| : <!-- Rapperswil -->\n| 1:1 <!-- Wil -->\n| 2:0 <!-- Winterthur -->\n|class=\"hintergrundfarbe5\"|\n|-\n|colspan=\"11\" class=\"hintergrundfarbe-basis\" style=\"text-align:left; border-left:hidden; border-right:hidden; border-bottom:hidden;\"|<small>'''Stand: 20. November 2026'''</small>\n|}\n";
// en.wikipedia: 2026–27 1. Liga Classic, grupo 1 (Sports table con team1=..teamN=)
const LIGA1_GRUPO1 = "{{#invoke:Sports table|main|style=WDL\n\n|source=[https://matchcenter.el-pl.ch/default.aspx?lng=1&ln=12010 Erste Liga]\n|name_AZZ=[[USI Azzurri]]\n|name_PRI=[[FC Prishtina Bern|Prishtina Bern]]\n|name_SFM=[[Servette FC|Servette U-21]]\n|name_LSL=[[FC Lausanne-Sport|Lausanne-Sport U-21]]\n|name_SIM=[[FC Sion|Sion U-21]]\n|name_PGT=[[FC Portalban/Gletterens|Portalban/Gletterens]]\n|name_MON=[[FC Monthey|Monthey]]\n|name_NAT=[[FC Naters Oberwallis|Naters Oberwallis]]\n|name_LAN=[[Lancy FC|Lancy]]\n|name_ECH=[[FC Echallens Région|Echallens Région]]\n|name_MEY=[[FC Meyrin|Meyrin]]\n|name_CHE=[[CS Chênois]]\n|name_PAY=[[FC Stade-Payerne|Stade-Payerne]]\n|name_LCF=[[FC La Chaux-de-Fonds|La Chaux-de-Fonds]]\n|name_COF=[[FC Coffrane|Coffrane]]\n|name_VEV=[[Vevey-Sports]]\n\n<!--UPDATE standings below (including date)-->\n|update=22 November 2026\n|win_AZZ=11 |draw_AZZ=0 |loss_AZZ=4 |gf_AZZ=34 |ga_AZZ=18\n|win_PRI=11 |draw_PRI=3 |loss_PRI=1 |gf_PRI=41 |ga_PRI=13\n|win_SFM=7 |draw_SFM=3 |loss_SFM=5 |gf_SFM=26 |ga_SFM=31\n|win_LSL=7 |draw_LSL=4 |loss_LSL=4 |gf_LSL=27 |ga_LSL=16\n|win_SIM=7 |draw_SIM=4 |loss_SIM=4 |gf_SIM=22 |ga_SIM=19\n|win_PGT=9 |draw_PGT=2 |loss_PGT=4 |gf_PGT=27 |ga_PGT=17\n|win_MON=7 |draw_MON=5 |loss_MON=3 |gf_MON=26 |ga_MON=21\n|win_NAT=7 |draw_NAT=2 |loss_NAT=6 |gf_NAT=32 |ga_NAT=34\n|win_LAN=5 |draw_LAN=1 |loss_LAN=9 |gf_LAN=25 |ga_LAN=28\n|win_ECH=5 |draw_ECH=3 |loss_ECH=7 |gf_ECH=23 |ga_ECH=30\n|win_MEY=4 |draw_MEY=2 |loss_MEY=9 |gf_MEY=23 |ga_MEY=26\n|win_CHE=6 |draw_CHE=2 |loss_CHE=7 |gf_CHE=29 |ga_CHE=27\n|win_PAY=3 |draw_PAY=3 |loss_PAY=9 |gf_PAY=22 |ga_PAY=34\n|win_LCF=5 |draw_LCF=1 |loss_LCF=9 |gf_LCF=19 |ga_LCF=39\n|win_COF=4 |draw_COF=5 |loss_COF=6 |gf_COF=18 |ga_COF=21\n|win_VEV=2 |draw_VEV=0 |loss_VEV=13 |gf_VEV=19 |ga_VEV=39\n\n<!--UPDATE positions below (check tiebreakers)-->\n|team1=PRI  |team2=AZZ  |team3=PGT  |team4=MON  |team5=LSL  |team6=SIM  |team7=SFM  |team8=NAT\n|team9=CHE  |team10=ECH  |team11=COF  |team12=LAN  |team13=LCF  |team14=MEY  |team15=PAY  |team16=VEV\n\n|res_col_header=Q\n|result1=KO |result2=KO |result3=PP |result15=RE |result16=RE \n|col_KO=yellow1 |text_KO=Advance to the [[#Promotion play-offs|promotion play-offs]]\n|col_PP=blue1 |text_PP=Possible [[#Promotion play-offs|promotion play-offs]]\n\n|col_RE=red1 |text_RE=Relegated to the [[2027–28 2. Liga Interregional]]\n}}\n\n";

test('de: Fußballtabelle/Zeile -> clasificación', () => {
  const { standings, matches } = parseNlDe(HESSENLIGA, 'de');
  assert.equal(standings.length, 1);
  assert.equal(matches.length, 0);
  const [a, , , d] = standings[0].equipos;
  assert.deepEqual(a, { nombre: 'TSV Eintracht Stadtallendorf', pos: 1, pj: 19, g: 13, e: 3, p: 3, gf: 51, gc: 13 });
  assert.equal(standings[0].equipos[1].nombre, 'SV Unter-Flockenbach'); // sin el '(N)' de recién ascendido
  assert.equal(d.nombre, 'SV Darmstadt 98 II'); // sin la nota {{FN|U23}}
});

test('de: Kreuztabelle con escudos en la cabecera -> partidos', () => {
  const { matches } = parseNlDe(CHALLENGE_KREUZ, 'de');
  assert.equal(matches.length, 70);
  assert.deepEqual(matches[0], { local: 'FC Aarau', visitante: 'Étoile Carouge FC', gl: 1, gv: 2 });
  assert.ok(matches.some((m) => m.local === 'Étoile Carouge FC' && m.visitante === 'FC Aarau' && m.gl === 3 && m.gv === 0));
  assert.ok(matches.every((m) => m.local !== m.visitante));
  assert.equal(new Set(matches.map((m) => m.local)).size, 10);
});

test('en/nl: Sports table con team1..teamN', () => {
  const { standings } = parseNlDe(LIGA1_GRUPO1, 'en');
  assert.equal(standings[0].equipos.length, 16);
  assert.deepEqual(standings[0].equipos[0], { nombre: 'Prishtina Bern', pj: 15, g: 11, e: 3, p: 1, gf: 41, gc: 13, pos: 1 });
});

test('buildLeagueNlDe: perfiles y partidos', () => {
  const l = buildLeagueNlDe('Suiza - Challenge League', 'Challenge League 2026/27', CHALLENGE_KREUZ, 'de');
  assert.equal(l.partidos, 70);
  assert.equal(l.conResultados, true);
  assert.equal(l.equipos.length, 10);
  assert.match(l.fuente, /^https:\/\/de\.wikipedia\.org\/wiki\/Challenge_League_2026/);
  const aarau = l.equipos.find((e) => e.nombre === 'FC Aarau');
  assert.equal(aarau.casa.pj + aarau.fuera.pj, 14); // sin clasificación en el fragmento: pj sale de la tabla
});

test('sliceSection recorta una categoría de una página con varias', () => {
  const text = '== Erste Leistungsstufe ==\nA\n== Dritte Leistungsstufe – Regionalliga ==\n=== Regionalliga Ost ===\nB\n== Weblinks ==\nC';
  const s = sliceSection(text, 'Dritte Leistungsstufe');
  assert.ok(s.includes('B') && !s.includes('A\n') && !s.includes('Weblinks'));
});

test('LIGAS_CENTRO_EUROPA bien formada', () => {
  assert.ok(LIGAS_CENTRO_EUROPA.length >= 30);
  for (const [liga, title, lang] of LIGAS_CENTRO_EUROPA) {
    assert.match(liga, /^[^-]+ - .+/);
    assert.ok(title.length > 3);
    assert.ok(['en', 'nl', 'de'].includes(lang));
  }
});

test('wikitextManyLang: lotes de 50, idioma y redirecciones', async () => {
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(url);
    const titles = decodeURIComponent(new URL(url).searchParams.get('titles')).split('|');
    return { status: 200, headers: new Map(), json: async () => ({ query: {
      redirects: [{ from: 'Alias', to: 'Real' }],
      pages: titles.map((t) => (t === 'Alias' ? { title: 'Real', revisions: [{ slots: { main: { content: 'txt-Real' } } }] }
        : t === 'Falta' ? { title: t, missing: true } : { title: t, revisions: [{ slots: { main: { content: 'txt-' + t } } }] })),
    } }) };
  };
  const m = await wikitextManyLang('nl', ['Alias', 'Falta', 'Derde divisie 2026/27'], fakeFetch);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].startsWith('https://nl.wikipedia.org/w/api.php?'));
  assert.deepEqual(m.get('Alias'), { title: 'Real', text: 'txt-Real' });
  assert.equal(m.has('Falta'), false);
  assert.equal(m.get('Derde divisie 2026/27').text, 'txt-Derde divisie 2026/27');
});
