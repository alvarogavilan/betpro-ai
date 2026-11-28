// Ligas menores de Inglaterra, Escocia, Gales, Irlanda del Norte e Irlanda (Wikipedia en inglés).
// [liga como la llama Bet365, título exacto de Wikipedia, idioma de la wiki]
// La National League (N/S) se lee de sus plantillas de tabla: la página de temporada solo las transcluye
// y las tres divisiones se mezclarían en una sola liga.
// Varias páginas usan |team1=..., auto_generate_standings o resultados match1_/match2_ (a dos vueltas):
// conviene procesarlas con buildLeagueExtra() de src/parsers/en-extra.mjs.
export const LIGAS_REINO_UNIDO = [
  ['Inglaterra - National League', 'Template:2026–27 National League table', 'en'],
  ['Inglaterra - National League North', 'Template:2026–27 National League North table', 'en'],
  ['Inglaterra - National League South', 'Template:2026–27 National League South table', 'en'],
  ['Inglaterra - Northern Premier League', '2026–27 Northern Premier League', 'en'],
  ['Inglaterra - Southern League', '2026–27 Southern Football League', 'en'],
  ['Inglaterra - Isthmian League', '2026–27 Isthmian League', 'en'],
  ['Inglaterra - Northern League', '2026–27 Northern Football League', 'en'],
  ['Inglaterra - North West Counties League', '2026–27 North West Counties Football League', 'en'],
  ['Inglaterra - Northern Counties East League', '2026–27 Northern Counties East Football League', 'en'],
  ['Inglaterra - Midland League', '2026–27 Midland Football League', 'en'],
  ['Inglaterra - United Counties League', '2026–27 United Counties League', 'en'],
  ['Inglaterra - Eastern Counties League', '2026–27 Eastern Counties Football League', 'en'],
  ['Inglaterra - Essex Senior League', '2026–27 Essex Senior Football League', 'en'],
  ['Inglaterra - Spartan South Midlands League', '2026–27 Spartan South Midlands Football League', 'en'],
  ['Inglaterra - Combined Counties League', '2026–27 Combined Counties Football League', 'en'],
  ['Inglaterra - Hellenic League', '2026–27 Hellenic Football League', 'en'],
  ['Inglaterra - Southern Combination League', '2026–27 Southern Combination Football League', 'en'],
  ['Inglaterra - Southern Counties East League', '2026–27 Southern Counties East Football League', 'en'],
  ['Inglaterra - Wessex League', '2026–27 Wessex Football League', 'en'],
  ['Inglaterra - Western League', '2026–27 Western Football League', 'en'],
  ['Inglaterra - South West Peninsula League', '2026–27 South West Peninsula League', 'en'],
  ['Escocia - Premiership', '2026–27 Scottish Premiership', 'en'],
  ['Escocia - Championship', '2026–27 Scottish Championship', 'en'],
  ['Escocia - League One', '2026–27 Scottish League One', 'en'],
  ['Escocia - League Two', '2026–27 Scottish League Two', 'en'],
  ['Escocia - Highland League', '2026–27 Highland Football League', 'en'],
  ['Escocia - Lowland League', '2026–27 Lowland Football League', 'en'],
  ['Escocia - North Caledonian League', '2026–27 North Caledonian Football League', 'en'],
  ['Gales - Cymru Premier', '2026–27 Cymru Premier', 'en'],
  ['Irlanda del Norte - Premiership', '2026–27 NIFL Premiership', 'en'],
  ['Irlanda del Norte - Championship', '2026–27 NIFL Championship', 'en'],
  ['Irlanda - Premier Division', '2026 League of Ireland Premier Division', 'en'],
  ['Irlanda - First Division', '2026 League of Ireland First Division', 'en'],
  ['Irlanda - Premier Division Femenina', "2026 League of Ireland Women's Premier Division", 'en'],
];
