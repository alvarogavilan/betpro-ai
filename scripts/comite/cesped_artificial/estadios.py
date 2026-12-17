"""Superficie del campo de cada equipo por temporada (1 = césped artificial, 0 = natural o híbrido, None = no documentado).
temp = año natural en ligas de verano (NOR, SWE, FIN, USA, IRL…) y año de inicio en las de invierno (2019 = 2019/20).

FUENTES (solo Wikipedia; consultadas el 17/12/2026):
- NOR, SWE, FIN, DNK: columna «Turf» de la tabla de estadios de los artículos de temporada de en.wikipedia
  («2006 Tippeligaen»…«2026 Eliteserien», «2012 Allsvenskan»…«2026 Allsvenskan», «2017 Veikkausliiga»…«2026 Veikkausliiga»,
  «2012–13 Danish Superliga»…«2026–27 Danish Superliga»); filas en temporadas_wiki.jsonl (workflow cesped-artificial,
  rama cesped-artificial-datos). Huecos de una temporada sin fila se rellenan solo si la temporada anterior y la
  siguiente documentadas (±3 años) coinciden. Finlandia 2012-2016: sin tabla → None.
- Resto: artículo del estadio (en/nl/de.wikipedia), citado en cada entrada. «Híbrido» cuenta como natural.
- Ligas sin artículo por temporada se tratan como «todo natural salvo las excepciones listadas» SOLO donde la norma de la liga
  lo garantiza (EFL League One/Two: prohíbe el artificial) o la lista es completa en Wikipedia; en el resto, los equipos
  no listados son None (no entran).
"""
import json, os, re, collections

AQUI = os.path.dirname(os.path.abspath(__file__))

# ---------------------------------------------------------------- tablas de temporada (NOR, SWE, FIN, DNK)
ALIAS = {
    'NOR': {'Aalesund': ['Aalesund'], 'Bodo/Glimt': ['Bodø/Glimt'], 'Brann': ['Brann'], 'Bryne': ['Bryne'], 'Fredrikstad': ['Fredrikstad'],
            'Ham-Kam': ['HamKam'], 'HamKam': ['HamKam'], 'Haugesund': ['Haugesund'], 'Honefoss': ['Hønefoss'], 'Jerv': ['Jerv'],
            'KFUM Oslo': ['KFUM Oslo', 'KFUM'], 'Kongsvinger': ['Kongsvinger'], 'Kristiansund': ['Kristiansund'], 'Lillestrom': ['Lillestrøm'],
            'Mjondalen': ['Mjøndalen'], 'Molde': ['Molde'], 'Odd': ['Odd', 'Odd Grenland'], 'Ranheim': ['Ranheim'], 'Rosenborg': ['Rosenborg'],
            'Sandefjord': ['Sandefjord'], 'Sandnes': ['Sandnes Ulf'], 'Sarpsborg 08': ['Sarpsborg 08', 'Sarpsborg'], 'Sogndal': ['Sogndal'],
            'Stabaek': ['Stabæk'], 'Start': ['Start'], 'Stromsgodset': ['Strømsgodset'], 'Tromso': ['Tromsø'], 'Valerenga': ['Vålerenga'],
            'Viking': ['Viking']},
    'SWE': {'AFC Eskilstuna': ['AFC Eskilstuna'], 'AIK': ['AIK'], 'Atvidabergs': ['Åtvidabergs FF'], 'Brommapojkarna': ['IF Brommapojkarna'],
            'Dalkurd': ['Dalkurd FF'], 'Degerfors': ['Degerfors IF'], 'Djurgarden': ['Djurgårdens IF'], 'Elfsborg': ['IF Elfsborg'],
            'Falkenbergs': ['Falkenbergs FF'], 'GAIS': ['GAIS'], 'Gefle': ['Gefle IF'], 'Goteborg': ['IFK Göteborg'], 'Hacken': ['BK Häcken'],
            'Halmstad': ['Halmstads BK'], 'Hammarby': ['Hammarby IF'], 'Helsingborg': ['Helsingborgs IF'], 'Jonkopings': ['Jönköpings Södra IF'],
            'Kalmar': ['Kalmar FF'], 'Malmo FF': ['Malmö FF'], 'Mjallby': ['Mjällby AIF'], 'Norrkoping': ['IFK Norrköping'], 'Orebro': ['Örebro SK'],
            'Orgryte': ['Örgryte IS'], 'Oster': ['Östers IF'], 'Osters': ['Östers IF'], 'Ostersunds': ['Östersunds FK'], 'Sirius': ['IK Sirius'],
            'Sundsvall': ['GIF Sundsvall'], 'Syrianska': ['Syrianska FC'], 'Trelleborgs': ['Trelleborgs FF'], 'Varberg': ['Varbergs BoIS'],
            'Varnamo': ['IFK Värnamo'], 'Vasteras SK': ['Västerås SK']},
    'FIN': {'AC Oulu': ['AC Oulu'], 'Ekenas': ['Ekenäs IF'], 'Gnistan': ['IF Gnistan'], 'HIFK': ['HIFK', 'HIFK Fotboll'],
            'HJK': ['HJK', 'Helsingin Jalkapalloklubi'], 'Haka': ['FC Haka'], 'Honka': ['FC Honka'], 'Ilves': ['Ilves', 'FC Ilves'],
            'Inter Turku': ['FC Inter Turku', 'FC Inter', 'Inter Turku'], 'JJK Jyvaskyla': ['JJK Jyväskylä'], 'Jaro': ['FF Jaro'],
            'KPV Kokkola': ['KPV'], 'KTP': ['KTP'], 'KuPS': ['KuPS', 'Kuopion Palloseura'], 'Lahti': ['FC Lahti'], 'Mariehamn': ['IFK Mariehamn'],
            'PS Kemi': ['PS Kemi', 'Palloseura Kemi Kings'], 'Rovaniemi': ['RoPS'], 'SJK': ['SJK', 'Seinäjoen Jalkapallokerho'], 'TPS': ['TPS'],
            'VPS': ['VPS', 'Vaasan Palloseura']},
}
# Dinamarca: la celda del club viene en una plantilla de orden; se identifica por la ciudad de la fila.
DNK_CIUDAD = {'Aalborg': 'Aalborg', 'Aarhus': 'Aarhus', 'Brondby': 'Brøndby', 'Esbjerg': 'Esbjerg', 'FC Copenhagen': 'Copenhagen',
              'Fredericia': 'Fredericia', 'Helsingor': 'Helsingør', 'Hobro': 'Hobro', 'Horsens': 'Horsens', 'Hvidovre IF': 'Hvidovre',
              'Lyngby': ['Lyngby', 'Kongens Lyngby'], 'Midtjylland': 'Herning', 'Nordsjaelland': 'Farum', 'Odense': 'Odense',
              'Randers FC': 'Randers', 'Silkeborg': 'Silkeborg', 'Sonderjyske': 'Haderslev', 'Vejle': 'Vejle', 'Vendsyssel': 'Hjørring',
              'Vestsjaelland': 'Slagelse', 'Viborg': 'Viborg'}


def _valor(s):
    s = s.lower()
    if 'artificial' in s and 'natural' not in s: return 1
    if 'natural' in s or 'hybrid' in s or 'grass' in s or 'gras' in s: return 0
    return None


def _tablas():
    T = collections.defaultdict(lambda: collections.defaultdict(dict))   # liga → nombre wiki → año → valor
    for l in open(os.path.join(AQUI, 'temporadas_wiki.jsonl')):
        d = json.loads(l)
        cab = d['cab']
        idx = [k for k, h in enumerate(cab) if re.search('turf|surface|pitch', h, re.I)]
        if not idx: continue
        i = idx[0]
        for f in d['filas']:
            if len(f) <= i or f[0] in ('Team', 'Club'): continue
            nombre = f[1] if d['liga'] == 'DNK' else f[0]
            v = _valor(f[i])
            if v is not None: T[d['liga']][nombre][d['temp']] = v
    out = {}
    for liga, al in ALIAS.items():
        for fd, wikis in al.items():
            m = {}
            for w in wikis: m.update(T[liga].get(w, {}))
            out[(liga, fd)] = m
    for fd, c in DNK_CIUDAD.items():
        m = {}
        for w in (c if isinstance(c, list) else [c]): m.update(T['DNK'].get(w, {}))
        out[('DNK', fd)] = m
    return out


TAB = _tablas()


def _de_tabla(liga, team, y):
    m = TAB.get((liga, team))
    if m is None: return None
    if y in m: return m[y]
    antes = [a for a in m if y - 3 <= a < y]; despues = [a for a in m if y < a <= y + 3]
    if antes and despues and m[max(antes)] == m[min(despues)]: return m[max(antes)]
    return None


# ---------------------------------------------------------------- resto: tramos (desde, hasta, valor) por equipo, None = sin documentar
# formato: equipo → [(primer_temp, último_temp, valor)], fuera de los tramos → valor por defecto de la liga (o None)
FIN_T = 9999
MANUAL = {
    'Scotland': {   # en.wikipedia, artículo de cada estadio; St Johnstone: «List of football stadiums in Scotland» dice artificial
                    # pero el artículo de McDiarmid Park dice «Grass» → se deja natural (conflicto anotado).
        'Hamilton': [(2004, 2007, 1), (2008, 2012, 0), (2013, FIN_T, 1)],          # New Douglas Park; 2025 Broadwood (artificial)
        'Kilmarnock': [(1900, 2013, 0), (2014, 2025, 1), (2026, FIN_T, 0)],       # Rugby Park: FieldTurf 2014-15, híbrido artificial 2019, natural 2026
        'Livingston': [(1900, 2012, 0), (2013, 2017, None), (2018, FIN_T, 1)],    # Almondvale: infobox artificial; fecha no documentada en Wikipedia
        'Falkirk': [(1900, 2012, 0), (2013, FIN_T, 1)],                           # Falkirk Stadium: artificial junio 2013
        'Airdrie Utd': [(1900, 2009, None), (2010, FIN_T, 1)],                    # Excelsior: 3G desde 2010-11
        'Alloa': [(1900, 2006, 0), (2007, FIN_T, 1)],                             # Recreation Park: artificial desde 2007-08
        'Stenhousemuir': [(1900, 2007, None), (2008, FIN_T, 1)],                  # Ochilview: sintético (fecha no documentada)
        'East Stirling': [(1900, 2007, None), (2008, FIN_T, 1)],                  # Ochilview 2008-18, Falkirk Stadium 2018-
        'Forfar': [(1900, 2011, 0), (2012, FIN_T, 1)],                            # Station Park: 3G 2012
        'Montrose': [(1900, 2005, 0), (2006, FIN_T, 1)],                          # Links Park: all-weather 2006
        'Annan Athletic': [(1900, 2011, 0), (2012, FIN_T, 1)],                    # Galabank: 3G 2012-13
        'East Fife': [(1900, 2016, 0), (2017, FIN_T, 1)],                         # Bayview: 3G mayo 2017
        'Raith Rvs': [(1900, 2017, 0), (2018, FIN_T, 1)],                         # Stark's Park: artificial 2018
        'Queen of Sth': [(1900, 2012, 0), (2013, FIN_T, 1)],                      # Palmerston Park: artificial 2013-14
        'Cove Rangers': [(1900, FIN_T, 1)], 'Clyde': [(1900, FIN_T, 1)],          # Balmoral / Broadwood, New Douglas Park
        'Kelty Hearts': [(1900, FIN_T, 1)], 'Spartans': [(1900, FIN_T, 1)], 'East Kilbride': [(1900, FIN_T, 1)],
        'Edinburgh City': [(1900, 2016, None), (2017, FIN_T, 1)], 'FC Edinburgh': [(1900, FIN_T, 1)],
        'Queens Park': [(1900, 2020, 0), (2021, FIN_T, None)],                    # Hampden → varios campos desde 2021
        'Bonnyrigg Rose': [(1900, FIN_T, None)], 'Gretna': [(1900, FIN_T, None)],
        '_defecto': 0,   # resto: natural (Stirling, Albion Rovers, Berwick: «Grass» en su artículo)
    },
    'Netherlands': {  # nl/en.wikipedia (Erve Asito, Van Donge & De Roo, Bingoal, De Koel, Cambuurstadion, Mandemakers, De Oude Meerdijk);
                      # en.wikipedia «Artificial turf»: prohibido en la Eredivisie desde 2025-26
        'Heracles': [(2003, 2023, 1), (2024, FIN_T, 0)], 'Excelsior': [(1900, 2009, None), (2010, 2024, 1), (2025, FIN_T, 0)],
        'Den Haag': [(1900, 2012, 0), (2013, 2019, 1), (2020, FIN_T, 0)], 'VVV Venlo': [(1900, 2012, 0), (2013, 2019, 1), (2020, FIN_T, 0)],
        'Cambuur': [(1900, 2004, 0), (2005, 2007, 1), (2008, 2012, 0), (2013, 2023, 1), (2024, 2025, None), (2026, FIN_T, 0)],
        'Waalwijk': [(1900, 2013, None), (2014, 2018, 1), (2019, FIN_T, 0)], 'FC Emmen': [(2014, 2024, 1), (2025, FIN_T, 0)],
        'Sparta Rotterdam': [(2014, 2021, 1), (2022, FIN_T, 0)], 'Sparta': [(1900, 2013, 0)],
        'Zwolle': [(1900, 2012, None), (2013, 2019, 1), (2020, FIN_T, 0)], 'Almere City': [(1900, 2024, 1), (2025, FIN_T, 0)],
        'Volendam': [(1900, 2024, 1), (2025, FIN_T, 0)], 'Telstar': [(1900, FIN_T, 0)], 'Dordrecht': [(1900, FIN_T, 1)],
        'Roda': [(1900, FIN_T, None)], 'Roda JC': [(1900, FIN_T, None)], 'NAC Breda': [(1900, FIN_T, None)], 'Graafschap': [(1900, FIN_T, None)],
        'Roosendaal': [(1900, FIN_T, None)], 'Go Ahead Eagles': [(1900, FIN_T, 0)],
        '_defecto': 0,
    },
    'Switzerland': {  # de.wikipedia «Stadion Wankdorf (2005)», «Stockhorn Arena», «Stade de la Maladière», «Stade de la Tuilière», «Pontaise»
        'Young Boys': [(1900, 2004, 0), (2005, 2005, None), (2006, 2010, 1), (2011, 2011, None), (2012, 2013, 0), (2014, 2024, 1), (2025, FIN_T, None)],
        'Thun': [(1900, 2010, None), (2011, FIN_T, 1)], 'Xamax': [(1900, FIN_T, 1)],
        'Lausanne': [(1900, 2019, 0), (2020, 2020, None), (2021, FIN_T, 1)], 'Lausanne Ouchy': [(1900, FIN_T, 0)],
        '_defecto': 0,
    },
    'United States': {  # en.wikipedia: Lumen Field, Providence Park, BC Place, Gillette Stadium, Mercedes-Benz Stadium, Bank of America Stadium,
                        # Huntington Bank Stadium (Minnesota 2017-18), Nippert Stadium (Cincinnati 2019-20); el resto, campos de hierba
        'Seattle Sounders': [(1900, FIN_T, 1)], 'Portland Timbers': [(1900, FIN_T, 1)], 'Vancouver Whitecaps': [(2011, FIN_T, 1)],
        'New England Revolution': [(2006, FIN_T, 1)], 'Atlanta Utd': [(2017, FIN_T, 1)], 'Charlotte': [(2021, FIN_T, 1)],
        'Minnesota United': [(2017, 2018, 1), (2019, FIN_T, 0)], 'FC Cincinnati': [(2019, 2020, 1), (2021, FIN_T, 0)],
        'CF Montreal': [(1900, FIN_T, None)],   # parte de cada temporada en el Estadio Olímpico (artificial)
        '_defecto': 0,
    },
    'England': {  # en.wikipedia: Gander Green Lane, Hayes Lane, Gallagher Stadium, Wetherby Road; EFL prohíbe el artificial
        'Sutton': [(2015, 2020, 1), (2021, FIN_T, 0)], 'Bromley': [(1900, 2016, 0), (2017, 2018, None), (2019, 2023, 1), (2024, FIN_T, 0)],
        'Maidstone': [(2012, FIN_T, 1)], 'Harrogate': [(2016, 2019, 1), (2020, FIN_T, 0)],
        'Dorking': [(1900, FIN_T, None)], 'Hornchurch': [(1900, FIN_T, None)], 'Worthing': [(1900, FIN_T, None)], 'Hyde United': [(1900, FIN_T, None)],
        '_defecto': 0,   # EFL (E2/E3): natural por reglamento; National League: natural salvo los listados (supuesto: no hay lista completa en Wikipedia)
    },
    'Ireland': {  # en.wikipedia: Oriel Park (artificial 2005-), Brandywell (3G 2018-2025), Showgrounds «Grass»
        'Dundalk': [(2005, FIN_T, 1)], 'Derry City': [(1900, 2017, None), (2018, 2025, 1), (2026, FIN_T, None)], 'Sligo Rovers': [(1900, FIN_T, 0)],
        '_defecto': None,
    },
    'Russia': {  # en.wikipedia «Zvezda Stadium» (artificial desde 2005); el resto de la RPL no está documentado → fuera
        'Amkar': [(2005, FIN_T, 1)], '_defecto': None,
    },
    'France': {  # de.wikipedia «Stade du Moustoir»: Kunstrasen desde 2010-11, hoy híbrido (fecha del cambio no documentada)
        'Lorient': [(1900, 2009, 0), (2010, 2021, 1), (2022, FIN_T, None)], 'Red Star': [(1900, FIN_T, None)], 'Concarneau': [(1900, FIN_T, None)],
        '_defecto': 0,
    },
}
TABLA_PAIS = {'Norway': 'NOR', 'Sweden': 'SWE', 'Finland': 'FIN', 'Denmark': 'DNK'}


def superficie(pais, team, y, liga=None):
    if pais in TABLA_PAIS:
        return _de_tabla(TABLA_PAIS[pais], team, y)
    M = MANUAL.get(pais)
    if M is None: return None
    for a, b, v in M.get(team, []):
        if a <= y <= b: return v
    if team in M: return M.get('_defecto')
    if liga == 'EC' and '_defecto_EC' in M: return M['_defecto_EC']
    return M.get('_defecto')


def dimensiones(pais, team, y):
    return None   # no hay dimensiones públicas sistemáticas (ver informe)
