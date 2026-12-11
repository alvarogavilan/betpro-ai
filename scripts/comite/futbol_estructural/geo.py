"""Coordenadas (lat, lon) y huso horario estándar (UTC) de la ciudad de cada equipo en las ligas grandes en
superficie (Rusia, Turquía, Brasil, MLS), con los nombres de football-data. Datos públicos de geografía.
Además, Ramadán (fechas aproximadas de inicio, 29-30 días) y capitales europeas para viajes UEFA."""
import datetime as dt

RUS = {  # nombre fd: (lat, lon, UTC)
    'Akhmat Grozny': (43.32, 45.69, 3), 'Akron Togliatti': (53.51, 49.42, 4), 'Amkar': (58.01, 56.25, 5),
    'Arsenal Tula': (54.19, 37.62, 3), 'Baltika': (54.71, 20.51, 2), 'CSKA Moscow': (55.75, 37.62, 3),
    'Dynamo Makhachkala': (42.98, 47.50, 3), 'Dynamo Moscow': (55.79, 37.56, 3), 'FK Anzi Makhackala': (42.98, 47.50, 3),
    'FK Rostov': (47.24, 39.71, 3), 'Fakel Voronezh': (51.67, 39.18, 3), 'Khimki': (55.89, 37.44, 3),
    'Krasnodar': (45.04, 38.98, 3), 'Krylya Sovetov': (53.20, 50.15, 4), 'Kuban': (45.04, 38.98, 3),
    'Lokomotiv Moscow': (55.80, 37.74, 3), 'M. Saransk': (54.18, 45.18, 3), 'Orenburg': (51.77, 55.10, 5),
    'Pari NN': (56.33, 44.00, 3), 'R. Volgograd': (48.71, 44.51, 3), 'Rodina Moscow': (55.75, 37.62, 3),
    'Rubin Kazan': (55.79, 49.12, 3), 'SKA Khabarovsk': (48.48, 135.08, 10), 'Sochi': (43.60, 39.73, 3),
    'Spartak Moscow': (55.82, 37.44, 3), 'Spartak Nalchik': (43.49, 43.62, 3), 'T. Moscow': (55.75, 37.62, 3),
    'Tambov': (52.72, 41.45, 3), 'Tomsk': (56.50, 84.97, 7), 'Torpedo Moscow': (55.75, 37.62, 3),
    'Tosno': (59.93, 30.34, 3), 'Ufa': (54.73, 55.96, 5), 'Ural': (56.84, 60.60, 5), 'Vladikavkaz': (43.02, 44.68, 3),
    'Volga N. Novgorod': (56.33, 44.00, 3), 'Volgar-Astrakhan': (46.35, 48.04, 4), 'Yenisey': (56.01, 92.89, 7),
    'Zenit': (59.93, 30.34, 3),
}
BRA = {
    'America MG': (-19.92, -43.94, -3), 'Athletico-PR': (-25.43, -49.27, -3), 'Atletico GO': (-16.68, -49.25, -3),
    'Atletico-MG': (-19.92, -43.94, -3), 'Avai': (-27.60, -48.55, -3), 'Bahia': (-12.97, -38.50, -3),
    'Botafogo RJ': (-22.91, -43.17, -3), 'Bragantino': (-22.95, -46.54, -3), 'CSA': (-9.65, -35.71, -3),
    'Ceara': (-3.73, -38.52, -3), 'Chapecoense-SC': (-27.10, -52.62, -3), 'Corinthians': (-23.55, -46.63, -3),
    'Coritiba': (-25.43, -49.27, -3), 'Criciuma': (-28.68, -49.37, -3), 'Cruzeiro': (-19.92, -43.94, -3),
    'Cuiaba': (-15.60, -56.10, -4), 'Figueirense': (-27.60, -48.55, -3), 'Flamengo RJ': (-22.91, -43.17, -3),
    'Fluminense': (-22.91, -43.17, -3), 'Fortaleza': (-3.73, -38.52, -3), 'Goias': (-16.68, -49.25, -3),
    'Gremio': (-30.03, -51.23, -3), 'Internacional': (-30.03, -51.23, -3), 'Joinville': (-26.30, -48.85, -3),
    'Juventude': (-29.17, -51.18, -3), 'Mirassol': (-20.82, -49.52, -3), 'Nautico': (-8.05, -34.90, -3),
    'Palmeiras': (-23.55, -46.63, -3), 'Parana': (-25.43, -49.27, -3), 'Ponte Preta': (-22.91, -47.06, -3),
    'Portuguesa': (-23.55, -46.63, -3), 'Remo': (-1.46, -48.50, -3), 'Santa Cruz': (-8.05, -34.90, -3),
    'Santos': (-23.96, -46.33, -3), 'Sao Paulo': (-23.55, -46.63, -3), 'Sport Recife': (-8.05, -34.90, -3),
    'Vasco': (-22.91, -43.17, -3), 'Vitoria': (-12.97, -38.50, -3),
}
USA = {
    'Atlanta Utd': (33.75, -84.39, -5), 'Austin FC': (30.27, -97.74, -6), 'CF Montreal': (45.50, -73.57, -5),
    'Charlotte': (35.23, -80.84, -5), 'Chicago Fire': (41.88, -87.63, -6), 'Chivas USA': (34.05, -118.24, -8),
    'Colorado Rapids': (39.74, -104.99, -7), 'Columbus Crew': (39.96, -83.00, -5), 'DC United': (38.90, -77.04, -5),
    'FC Cincinnati': (39.10, -84.51, -5), 'FC Dallas': (32.78, -96.80, -6), 'Houston Dynamo': (29.76, -95.37, -6),
    'Inter Miami': (26.19, -80.16, -5), 'Los Angeles FC': (34.01, -118.28, -8), 'Los Angeles Galaxy': (33.86, -118.26, -8),
    'Minnesota United': (44.95, -93.17, -6), 'Nashville SC': (36.16, -86.78, -6), 'New England Revolution': (42.09, -71.26, -5),
    'New York City': (40.83, -73.93, -5), 'New York Red Bulls': (40.74, -74.15, -5), 'Orlando City': (28.54, -81.38, -5),
    'Philadelphia Union': (39.83, -75.38, -5), 'Portland Timbers': (45.52, -122.68, -8), 'Real Salt Lake': (40.58, -111.89, -7),
    'San Diego FC': (32.78, -117.12, -8), 'San Jose Earthquakes': (37.35, -121.92, -8), 'Seattle Sounders': (47.60, -122.33, -8),
    'Sporting Kansas City': (39.12, -94.82, -6), 'St. Louis City': (38.63, -90.21, -6), 'Toronto FC': (43.63, -79.42, -5),
    'Vancouver Whitecaps': (49.28, -123.11, -8),
}
IST, ANK, IZM, ADA, KAY, MAL = (41.04, 29.00), (39.93, 32.86), (38.42, 27.14), (37.00, 35.32), (38.73, 35.48), (38.35, 38.31)
TUR = {k: v + (3,) for k, v in {
    'Ad. Demirspor': ADA, 'Adanaspor': ADA, 'Akhisar Belediyespor': (38.92, 27.84), 'Alanyaspor': (36.54, 32.00),
    'Altay': IZM, 'Amedspor': (37.91, 40.22), 'Ankaragucu': ANK, 'Ankaraspor': ANK, 'Antalyaspor': (36.89, 30.70),
    'Balikesirspor': (39.65, 27.88), 'Besiktas': IST, 'Bodrumspor': (37.04, 27.43), 'Bucaspor': IZM, 'Bursaspor': (40.19, 29.06),
    'Buyuksehyr': IST, 'Corum': (40.55, 34.95), 'Denizlispor': (37.78, 29.09), 'Diyarbakirspor': (37.91, 40.22),
    'Elazigspor': (38.67, 39.22), 'Erciyesspor': KAY, 'Erzurum BB': (39.90, 41.27), 'Erzurumspor': (39.90, 41.27),
    'Eskisehirspor': (39.78, 30.52), 'Eyupspor': IST, 'Fenerbahce': IST, 'Galatasaray': IST, 'Gaziantep': (37.07, 37.38),
    'Gaziantepspor': (37.07, 37.38), 'Genclerbirligi': ANK, 'Giresunspor': (40.91, 38.39), 'Goztep': IZM, 'Hacettepespor': ANK,
    'Hatayspor': (36.20, 36.16), 'Istanbulspor': IST, 'Karabukspor': (41.20, 32.62), 'Karagumruk': IST, 'Kasimpasa': IST,
    'Kayserispor': KAY, 'Kocaelispor': (40.77, 29.92), 'Konyaspor': (37.87, 32.48), 'Malatyaspor': MAL,
    'Manisaspor': (38.61, 27.43), 'Mersin Idman Yurdu': (36.80, 34.63), 'Orduspor': (40.98, 37.88), 'Osmanlispor': ANK,
    'Pendikspor': IST, 'Rizespor': (41.02, 40.52), 'Sakaryaspor': (40.78, 30.40), 'Samsunspor': (41.29, 36.33),
    'Sivasspor': (39.75, 37.02), 'Trabzonspor': (41.00, 39.72), 'Umraniyespor': IST, 'Yeni Malatyaspor': MAL}.items()}
EQUIPOS = {'X_Russia': RUS, 'X_Brazil': BRA, 'X_USA': USA, 'T1': TUR}

# Equipos de mayoría musulmana en Rusia (Cáucaso norte, Tartaristán y Baskortostán)
RUS_MUSULMAN = {'Akhmat Grozny', 'Dynamo Makhachkala', 'FK Anzi Makhackala', 'Spartak Nalchik', 'Rubin Kazan', 'Ufa'}

# Inicio aproximado del Ramadán (1 de Ramadán, calendario de Diyanet/Turquía); dura 29-30 días.
RAMADAN_INICIO = ['2005-10-04', '2006-09-24', '2007-09-13', '2008-09-01', '2009-08-22', '2010-08-11', '2011-08-01',
                  '2012-07-20', '2013-07-09', '2014-06-28', '2015-06-18', '2016-06-06', '2017-05-27', '2018-05-16',
                  '2019-05-06', '2020-04-24', '2021-04-13', '2022-04-02', '2023-03-23', '2024-03-11', '2025-03-01',
                  '2026-02-18']


def en_ramadan(d):
    for s in RAMADAN_INICIO:
        a = dt.date.fromisoformat(s)
        if a <= d < a + dt.timedelta(days=30):
            return True
    return False


# Capitales (o centro futbolístico) por país, para la distancia de los viajes europeos
PAIS = {
    'England': (51.5, -0.13), 'Scotland': (55.86, -4.25), 'Wales': (51.48, -3.18), 'Northern Ireland': (54.6, -5.93),
    'Ireland': (53.35, -6.26), 'Republic of Ireland': (53.35, -6.26), 'Spain': (40.42, -3.70), 'Portugal': (38.72, -9.14),
    'France': (48.86, 2.35), 'Italy': (41.9, 12.5), 'Germany': (50.94, 6.96), 'Netherlands': (52.37, 4.9),
    'Belgium': (50.85, 4.35), 'Luxembourg': (49.61, 6.13), 'Switzerland': (47.37, 8.54), 'Austria': (48.21, 16.37),
    'Denmark': (55.68, 12.57), 'Norway': (59.91, 10.75), 'Sweden': (59.33, 18.07), 'Finland': (60.17, 24.94),
    'Iceland': (64.15, -21.94), 'Faroe Islands': (62.01, -6.77), 'Poland': (52.23, 21.01), 'Czech Republic': (50.08, 14.44),
    'Czechia': (50.08, 14.44), 'Slovakia': (48.15, 17.11), 'Hungary': (47.5, 19.04), 'Slovenia': (46.06, 14.51),
    'Croatia': (45.81, 15.98), 'Serbia': (44.79, 20.45), 'Bosnia and Herzegovina': (43.86, 18.41), 'Bosnia-Herzegovina': (43.86, 18.41),
    'Montenegro': (42.44, 19.26), 'Kosovo': (42.66, 21.17), 'Albania': (41.33, 19.82), 'North Macedonia': (42.0, 21.43),
    'Macedonia': (42.0, 21.43), 'FYR Macedonia': (42.0, 21.43), 'Greece': (37.98, 23.73), 'Bulgaria': (42.7, 23.32),
    'Romania': (44.43, 26.1), 'Moldova': (47.01, 28.86), 'Ukraine': (50.45, 30.52), 'Belarus': (53.9, 27.56),
    'Lithuania': (54.69, 25.28), 'Latvia': (56.95, 24.11), 'Estonia': (59.44, 24.75), 'Russia': (55.75, 37.62),
    'Turkey': (41.01, 28.98), 'Türkiye': (41.01, 28.98), 'Cyprus': (35.17, 33.36), 'Israel': (32.08, 34.78),
    'Georgia': (41.72, 44.79), 'Armenia': (40.18, 44.51), 'Azerbaijan': (40.41, 49.87), 'Kazakhstan': (51.17, 71.45),
    'Malta': (35.9, 14.51), 'Andorra': (42.51, 1.52), 'San Marino': (43.94, 12.45), 'Gibraltar': (36.14, -5.35),
    'Liechtenstein': (47.14, 9.52), 'Monaco': (43.74, 7.42),
}
# País de cada división de football-data
DIV_PAIS = {'E0': 'England', 'E1': 'England', 'E2': 'England', 'E3': 'England', 'EC': 'England', 'SC0': 'Scotland',
            'SC1': 'Scotland', 'SC2': 'Scotland', 'SC3': 'Scotland', 'SP1': 'Spain', 'SP2': 'Spain', 'D1': 'Germany',
            'D2': 'Germany', 'I1': 'Italy', 'I2': 'Italy', 'F1': 'France', 'F2': 'France', 'N1': 'Netherlands',
            'B1': 'Belgium', 'P1': 'Portugal', 'T1': 'Turkey', 'G1': 'Greece', 'X_Russia': 'Russia'}
# Diferencia horaria local respecto a la hora del Reino Unido (horas de football-data)
DIV_OFFSET_UK = {'E0': 0, 'E1': 0, 'E2': 0, 'E3': 0, 'EC': 0, 'SC0': 0, 'SC1': 0, 'SC2': 0, 'SC3': 0, 'P1': 0,
                 'SP1': 1, 'SP2': 1, 'D1': 1, 'D2': 1, 'I1': 1, 'I2': 1, 'F1': 1, 'F2': 1, 'N1': 1, 'B1': 1, 'G1': 2}


def km(a, b):
    import math
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))
