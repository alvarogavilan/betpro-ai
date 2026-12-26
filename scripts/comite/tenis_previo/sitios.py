"""Nombre comercial del torneo (Polymarket) → ciudad del esquema Sackmann y sede con tiempo horario."""
import re, unicodedata
nn = lambda s: ' '.join(re.sub(r'[^a-z]', ' ', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()).split())
def ciudad(t): return ' '.join(w for w in nn(re.sub(r'\b(CH|W\d+|M\d+|125|125K|Masters|Indoor|Outdoor|Qualification|\+H)\b', ' ', str(t))).split() if len(w) > 2)
P = [('australian open', 'australian open', 'Australian Open'), ('roland garros', 'roland garros', 'French Open'), ('wimbledon', 'wimbledon', 'Wimbledon'), ('us open', 'open', 'US Open'), ('rolex paris', 'paris', None), ('shanghai rolex', 'shanghai', 'Shanghai'),
     ('miami open', 'miami', 'Miami'), ('internazionali', 'rome', 'Rome'), ('madrid open', 'madrid', 'Madrid'), ('china open', 'beijing', 'Beijing'), ('bnp paribas open', 'indian wells', 'Indian Wells'), ('cincinnati', 'cincinnati', 'Cincinnati'),
     ('national bank|canadian open', 'canada', 'Toronto|Montreal'), ('chennai', 'chennai', 'Chennai'), ('swiss indoors', 'basel', None), ('hong kong', 'hong kong', 'Hong Kong'), ('guangzhou open', 'guangzhou', 'Guangzhou'), ('erste bank', 'vienna', None), ("japan women", 'osaka', 'Osaka'),
     ('wuhan', 'wuhan', 'Wuhan'), ('qatar', 'doha', 'Doha'), ('dubai', 'dubai', 'Dubai'), ('european open', 'brussels', None), ('pan pacific|japan open', 'tokyo', 'Tokyo'), ('monte carlo', 'monte carlo', 'Monte Carlo'), ('ningbo open', 'ningbo', 'Ningbo'), ('nordic', 'stockholm', None),
     ('almaty', 'almaty', None), ('winston', 'winston salem', 'Winston-Salem'), ('charleston', 'charleston', 'Charleston'), ('brisbane international', 'brisbane', 'Brisbane'), ('asb classic', 'auckland', 'Auckland'), ('world tour finals', 'tour finals', None), ('atx', 'austin', 'Austin'),
     ('adelaide int', 'adelaide', 'Adelaide'), ('argentina open', 'buenos aires', 'Buenos Aires'), ('athens|hellenic', 'athens', None), ('bmw open', 'munich', 'Munich'), ('bad homburg', 'bad homburg', 'Bad Homburg'), ('barcelona open', 'barcelona', 'Barcelona'), ('bucharest open', 'bucharest', 'Bucharest'),
     ('chengdu', 'chengdu', 'Chengdu'), ('chile open', 'santiago', 'Santiago'), ('colsanitas', 'bogota', 'Bogota'), ('croatia', 'umag', 'Umag'), ('dallas', 'dallas', None), ('delray', 'delray beach', 'Delray Beach'), ('estoril', 'estoril', 'Estoril'), ('lalla meryem', 'rabat', 'Rabat'), ('generali', 'kitzbuhel', 'Kitzbuhel'),
     ('geneva open', 'geneva', 'Geneva'), ('hassan', 'marrakech', 'Marrakech'), ('guadalajara open', 'guadalajara', 'Guadalajara'), ('hsbc', 'queen club', 'London'), ('halle', 'halle', 'Halle'), ('hamburg european|^hamburg$', 'hamburg', 'Hamburg'), ('hangzhou', 'hangzhou', 'Hangzhou'), ('hobart int', 'hobart', 'Hobart'),
     ('iasi open', 'iasi', 'Iasi'), ('strasbourg', 'strasbourg', 'Strasbourg'), ('jiangxi', 'jiujiang', 'Jiujiang'), ('korea open', 'seoul', 'Seoul'), ('eastbourne', 'eastbourne', 'Eastbourne'), ('libema', 'hertogenbosch', 'Hertogenbosch'), ('prague open', 'prague', 'Livesport Prague Open'), ('los cabos', 'los cabos', 'Los Cabos'),
     ('lyon open', 'lyon', None), ('mallorca champ', 'mallorca', 'Mallorca'), ('merida', 'merida', 'Merida'), ('mexican open', 'acapulco', 'Acapulco'), ('monterrey', 'monterrey', 'Monterrey'), ('abu dhabi', 'abu dhabi', 'Abu Dhabi'), ('citi dc', 'washington', 'Washington'), ('nottingham open', 'nottingham', 'Nottingham'),
     ('rouen', 'rouen', None), ('sud de france', 'montpellier', None), ('moselle', 'metz', None), ('ostrava', 'ostrava', None), ('porsche', 'stuttgart', None), ('rio open', 'rio janeiro', 'Rio de Janeiro'), ('rotterdam', 'rotterdam', None), ('sao paulo open', 'sao paulo', 'Sao Paulo'), ('singapore open', 'singapore', None),
     ('stuttgart open', 'stuttgart', 'Stuttgart'), ('swedish open', 'bastad', 'Bastad'), ('swiss open', 'gstaad', 'Gstaad'), ('memphis', 'memphis', 'Memphis'), ('transylvania', 'cluj napoca', None), ('us men s clay', 'houston', 'Houston'), ('linz', 'linz', None), ('next gen', 'next gen finals', None)]
P = [(re.compile(a), b, c) for a, b, c in P]
def sitio(t):
    x = nn(re.sub(r', Qualification|\(Doubles\)', '', str(t)))
    for a, b, c in P:
        if a.search(x): return b, c
    return ciudad(re.sub(r'\bIndoors\b', '', str(t))), None
