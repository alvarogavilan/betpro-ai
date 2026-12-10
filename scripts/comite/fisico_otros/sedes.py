"""Sedes de los equipos de football-data «new» (BRA, MEX, USA, ARG): (lat, lon, altitud m, huso UTC en invierno boreal).
Coordenadas a nivel de ciudad del estadio (suficiente para tiempo diario y distancias de viaje).
Césped artificial en MLS durante 2012-2026: Seattle, Portland, Vancouver, New England, Atlanta (desde 2017), Charlotte (desde 2022)."""
BA, LP, COR, MZA, ROS, SFE, TUC = (-34.61, -58.44, 25), (-34.92, -57.95, 20), (-31.42, -64.19, 400), (-32.89, -68.83, 750), (-32.95, -60.65, 25), (-31.63, -60.70, 20), (-26.82, -65.22, 450)
BH, CWB, GYN, RIO, SP, POA, REC, SSA, FOR, FLN = (-19.92, -43.94, 850), (-25.43, -49.27, 935), (-16.68, -49.25, 750), (-22.91, -43.17, 10), (-23.55, -46.63, 760), (-30.03, -51.23, 10), (-8.05, -34.88, 10), (-12.97, -38.50, 10), (-3.73, -38.52, 20), (-27.60, -48.55, 5)
CDMX, GDL, MTY, PUE = (19.30, -99.15, 2240), (20.67, -103.35, 1560), (25.67, -100.31, 540), (19.04, -98.21, 2135)
LA = (33.86, -118.26, 20)
SEDES = {
    'BRA': {'America MG': BH, 'Atletico-MG': BH, 'Cruzeiro': BH, 'Athletico-PR': CWB, 'Coritiba': CWB, 'Parana': CWB, 'Atletico GO': GYN, 'Goias': GYN,
            'Avai': FLN, 'Figueirense': FLN, 'Bahia': SSA, 'Vitoria': SSA, 'Botafogo RJ': RIO, 'Flamengo RJ': RIO, 'Fluminense': RIO, 'Vasco': RIO,
            'Bragantino': (-22.95, -46.54, 820), 'CSA': (-9.67, -35.74, 10), 'Ceara': FOR, 'Fortaleza': FOR, 'Chapecoense-SC': (-27.10, -52.62, 670),
            'Corinthians': SP, 'Palmeiras': SP, 'Sao Paulo': SP, 'Portuguesa': SP, 'Criciuma': (-28.68, -49.37, 50), 'Cuiaba': (-15.60, -56.10, 165),
            'Gremio': POA, 'Internacional': POA, 'Joinville': (-26.30, -48.85, 5), 'Juventude': (-29.17, -51.18, 760), 'Mirassol': (-20.82, -49.52, 580),
            'Nautico': REC, 'Santa Cruz': REC, 'Sport Recife': REC, 'Ponte Preta': (-22.91, -47.06, 680), 'Remo': (-1.46, -48.50, 10), 'Santos': (-23.96, -46.33, 5)},
    'MEX': {'Atl. San Luis': (22.15, -100.98, 1860), 'Atlante': (21.16, -86.85, 10), 'Atlas': GDL, 'Guadalajara Chivas': GDL, 'Leones Negros': GDL,
            'Chiapas': (16.75, -93.12, 530), 'Club America': CDMX, 'Cruz Azul': CDMX, 'UNAM Pumas': CDMX, 'Club Leon': (21.12, -101.68, 1815),
            'Club Tijuana': (32.51, -117.04, 20), 'Dorados de Sinaloa': (24.80, -107.39, 50), 'Juarez': (31.69, -106.42, 1140), 'Lobos BUAP': PUE, 'Puebla': PUE,
            'Mazatlan FC': (23.24, -106.41, 10), 'Monarcas': (19.70, -101.19, 1920), 'Monterrey': MTY, 'Tigres UANL': MTY, 'Necaxa': (21.88, -102.29, 1880),
            'Pachuca': (20.10, -98.76, 2400), 'Queretaro': (20.59, -100.39, 1820), 'Santos Laguna': (25.54, -103.41, 1120), 'Toluca': (19.29, -99.66, 2660),
            'Veracruz': (19.17, -96.13, 10)},
    'USA': {'Atlanta Utd': (33.75, -84.40, 320), 'Austin FC': (30.39, -97.72, 230), 'CF Montreal': (45.56, -73.55, 30), 'Charlotte': (35.23, -80.85, 230),
            'Chicago Fire': (41.80, -87.70, 180), 'Chivas USA': LA, 'Los Angeles Galaxy': LA, 'Los Angeles FC': (34.01, -118.28, 60), 'Colorado Rapids': (39.81, -104.89, 1600),
            'Columbus Crew': (39.97, -83.02, 240), 'DC United': (38.87, -77.01, 10), 'FC Cincinnati': (39.11, -84.52, 150), 'FC Dallas': (33.15, -96.84, 200),
            'Houston Dynamo': (29.75, -95.35, 15), 'Inter Miami': (26.19, -80.16, 5), 'Minnesota United': (44.95, -93.17, 270), 'Nashville SC': (36.13, -86.77, 170),
            'New England Revolution': (42.09, -71.26, 90), 'New York City': (40.83, -73.93, 20), 'New York Red Bulls': (40.74, -74.15, 10), 'Orlando City': (28.54, -81.39, 30),
            'Philadelphia Union': (39.83, -75.38, 10), 'Portland Timbers': (45.52, -122.69, 30), 'Real Salt Lake': (40.58, -111.89, 1350), 'San Diego FC': (32.78, -117.12, 20),
            'San Jose Earthquakes': (37.35, -121.92, 20), 'Seattle Sounders': (47.60, -122.33, 10), 'Sporting Kansas City': (39.12, -94.82, 250),
            'St. Louis City': (38.63, -90.21, 140), 'Toronto FC': (43.63, -79.42, 80), 'Vancouver Whitecaps': (49.28, -123.11, 10)},
    'ARG': {**{t: BA for t in ['All Boys', 'Argentinos Jrs', 'Arsenal Sarandi', 'Banfield', 'Barracas Central', 'Boca Juniors', 'Chacarita Juniors', 'Defensa y Justicia',
                               'Dep. Riestra', 'Huracan', 'Independiente', 'Lanus', 'Nueva Chicago', 'Platense', 'Quilmes', 'Racing Club', 'River Plate', 'San Lorenzo',
                               'Temperley', 'Tigre', 'Velez Sarsfield']},
            'Estudiantes L.P.': LP, 'Gimnasia L.P.': LP, 'Aldosivi': (-38.00, -57.55, 20), 'Atl. Rafaela': (-31.25, -61.49, 100), 'Atl. Tucuman': TUC, 'San Martin T.': TUC,
            'Belgrano': COR, 'Instituto': COR, 'Talleres Cordoba': COR, 'Central Cordoba': (-27.79, -64.26, 190), 'Colon Santa FE': SFE, 'Colon Santa Fe': SFE,
            'Union de Santa Fe': SFE, 'Crucero del Norte': (-27.37, -55.90, 120), 'Estudiantes Rio Cuarto': (-33.13, -64.35, 440), 'Gimnasia Mendoza': MZA,
            'Godoy Cruz': MZA, 'Ind. Rivadavia': MZA, 'Newells Old Boys': ROS, 'Rosario Central': ROS, 'Olimpo Bahia Blanca': (-38.72, -62.27, 20),
            'Patronato': (-31.73, -60.53, 70), 'San Martin S.J.': (-31.54, -68.53, 650), 'Sarmiento Junin': (-34.58, -60.95, 80)},
}
CESPED_ARTIFICIAL = {'Seattle Sounders': 2012, 'Portland Timbers': 2012, 'Vancouver Whitecaps': 2012, 'New England Revolution': 2012, 'Atlanta Utd': 2017, 'Charlotte': 2022}
# altitud de sedes de Polymarket (Bolivia, Ecuador, Colombia, Perú): ciudad → (lat, lon, m); se emparejan por palabras del nombre del equipo
ALTURA_ANDES = {
    'la paz': 3640, 'bolivar': 3640, 'the strongest': 3640, 'always ready': 4090, 'el alto': 4090, 'oruro': 3735, 'san jose': 3735, 'potosi': 3970, 'nacional potosi': 3970,
    'real potosi': 3970, 'sucre': 2810, 'independiente petrolero': 2810, 'universitario de sucre': 2810, 'cochabamba': 2560, 'wilstermann': 2560, 'aurora': 2560,
    'palmaflor': 2560, 'gv san jose': 3735, 'real tomayapo': 1850, 'tarija': 1850, 'blooming': 416, 'oriente petrolero': 416, 'royal pari': 416, 'guabira': 260,
    'real santa cruz': 416, 'santa cruz': 416, 'abc': 416,
    'quito': 2850, 'liga de quito': 2850, 'ldu': 2850, 'independiente del valle': 2500, 'aucas': 2850, 'el nacional': 2850, 'deportivo quito': 2850, 'universidad catolica': 2850,
    'cumbaya': 2850, 'imbabura': 2200, 'mushuc runa': 2580, 'tecnico universitario': 2580, 'macara': 2580, 'cuenca': 2560, 'deportivo cuenca': 2560, 'libertad': 2100,
    'barcelona': 10, 'emelec': 10, 'guayaquil': 10, 'orense': 10, 'delfin': 10, '9 de octubre': 10, 'manta': 10,
    'bogota': 2640, 'millonarios': 2640, 'santa fe': 2640, 'la equidad': 2640, 'fortaleza': 2640, 'tunja': 2780, 'boyaca chico': 2780, 'pasto': 2530, 'deportivo pasto': 2530,
    'once caldas': 2150, 'manizales': 2150, 'medellin': 1500, 'atletico nacional': 1500, 'independiente medellin': 1500, 'envigado': 1600, 'aguilas doradas': 2150,
    'cali': 1000, 'america de cali': 1000, 'deportivo cali': 1000, 'barranquilla': 20, 'junior': 20, 'santa marta': 10, 'union magdalena': 10, 'cartagena': 10,
    'cucuta': 320, 'bucaramanga': 960, 'tolima': 1250, 'pereira': 1410, 'huila': 440, 'jaguares': 20, 'alianza': 300, 'llaneros': 470, 'patriotas': 2780,
    'cusco': 3400, 'cienciano': 3400, 'cusco fc': 3400, 'garcilaso': 3400, 'melgar': 2335, 'binacional': 3825, 'juliaca': 3825, 'ayacucho': 2760, 'adt': 3050,
    'sport huancayo': 3250, 'huancayo': 3250, 'cajamarca': 2750, 'utc': 2750, 'alianza lima': 150, 'universitario': 150, 'sporting cristal': 150, 'lima': 150,
}
