import re, unicodedata


def nor(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower().replace("'", '').replace('.', ' ').replace('-', ' ')
    s = re.sub(r'\b(fc|cf|afc|sc|ac|as|ss|ssc|us|cd|ud|sd|rc|rcd|ca|club|de|calcio|1907|1909|1913|1899|04|05|1846|1910|sv|vfl|vfb|tsg|fsv|bk|sk|jk|as|kv|krc|kaa|rsc|royal|the|and|fk|spor|kulubu|real)\b', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


ALI = {'man united': 'manchester united', 'man city': 'manchester city', 'nottm forest': 'nottingham forest', 'wolves': 'wolverhampton wanderers', 'ath madrid': 'atletico madrid', 'ath bilbao': 'athletic bilbao', 'paris sg': 'paris saint germain', 'spurs': 'tottenham',
       'ein frankfurt': 'eintracht frankfurt', 'mgladbach': 'borussia monchengladbach', 'dortmund': 'borussia dortmund', 'leverkusen': 'bayer leverkusen', 'inter': 'internazionale milano', 'sociedad': 'sociedad futbol', 'espanol': 'espanyol', 'betis': 'betis balompie',
       'vallecano': 'rayo vallecano', 'celta': 'celta vigo', 'sp lisbon': 'sporting cp', 'sp braga': 'sporting braga', 'sheffield weds': 'sheffield wednesday', 'qpr': 'queens park rangers', 'st gilloise': 'union saint gilloise', 'fc koln': 'koln', 'milan': 'milan', 'psv eindhoven': 'psv', 'hertha': 'hertha berlin'}


def sim(a, b):
    a = ALI.get(a, a); A, B = set(a.split()), set(b.split())
    if not A or not B: return 0
    t = sum(max([1.0 if x == y else (0.8 if len(x) >= 4 and len(y) >= 4 and (x.startswith(y[:4]) or y.startswith(x[:4])) else 0) for y in B]) for x in A)
    return t / max(len(A), 1)
