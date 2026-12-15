"""Equipos NHL: (lat, lon, huso estándar en horas, altitud m del pabellón) y nombres de sportsbookreviewsonline → siglas NHL."""
EQ = {
    'ANA': (33.81, -117.88, -8, 50), 'ARI': (33.53, -112.26, -7, 330), 'PHX': (33.53, -112.26, -7, 330), 'ATL': (33.76, -84.40, -5, 300),
    'BOS': (42.37, -71.06, -5, 5), 'BUF': (42.87, -78.88, -5, 180), 'CGY': (51.04, -114.05, -7, 1045), 'CAR': (35.80, -78.72, -5, 130),
    'CHI': (41.88, -87.67, -6, 180), 'COL': (39.75, -105.01, -7, 1609), 'CBJ': (39.97, -83.01, -5, 230), 'DAL': (32.79, -96.81, -6, 140),
    'DET': (42.34, -83.06, -5, 180), 'EDM': (53.55, -113.50, -7, 670), 'FLA': (26.16, -80.33, -5, 3), 'LAK': (34.04, -118.27, -8, 80),
    'MIN': (44.94, -93.10, -6, 230), 'MTL': (45.50, -73.57, -5, 40), 'NSH': (36.16, -86.78, -6, 150), 'NJD': (40.73, -74.17, -5, 10),
    'NYI': (40.72, -73.59, -5, 30), 'NYR': (40.75, -73.99, -5, 10), 'OTT': (45.30, -75.93, -5, 90), 'PHI': (39.90, -75.17, -5, 5),
    'PIT': (40.44, -79.99, -5, 230), 'SJS': (37.33, -121.90, -8, 25), 'SEA': (47.62, -122.35, -8, 50), 'STL': (38.63, -90.20, -6, 140),
    'TBL': (27.94, -82.45, -5, 5), 'TOR': (43.64, -79.38, -5, 80), 'UTA': (40.77, -111.90, -7, 1300), 'VAN': (49.28, -123.11, -8, 5),
    'VGK': (36.10, -115.18, -8, 610), 'WSH': (38.90, -77.02, -5, 20), 'WPG': (49.89, -97.14, -6, 230),
}
_N = {'Anaheim': 'ANA', 'Atlanta': 'ATL', 'Boston': 'BOS', 'Buffalo': 'BUF', 'Calgary': 'CGY', 'Carolina': 'CAR', 'Chicago': 'CHI',
      'Colorado': 'COL', 'Columbus': 'CBJ', 'Dallas': 'DAL', 'Detroit': 'DET', 'Edmonton': 'EDM', 'Florida': 'FLA', 'LosAngeles': 'LAK',
      'Minnesota': 'MIN', 'Montreal': 'MTL', 'NYIslanders': 'NYI', 'NYRangers': 'NYR', 'Nashville': 'NSH', 'NewJersey': 'NJD',
      'Ottawa': 'OTT', 'Philadelphia': 'PHI', 'Phoenix': 'PHX', 'Arizona': 'ARI', 'Pittsburgh': 'PIT', 'SanJose': 'SJS', 'Seattle': 'SEA',
      'StLouis': 'STL', 'TampaBay': 'TBL', 'Toronto': 'TOR', 'Vancouver': 'VAN', 'Vegas': 'VGK', 'Washington': 'WSH',
      'Winnipeg': 'WPG', 'WinnipegJets': 'WPG', 'Utah': 'UTA'}


def SBR_ABR(nombre, temporada):
    a = _N.get(str(nombre))
    if a in ('PHX', 'ARI'): a = 'PHX' if int(temporada) <= 2013 else 'ARI'
    return a


ESTRICTO = {'ANA', 'LAK', 'SJS', 'PHX', 'ARI', 'DAL', 'FLA', 'TBL', 'VGK'}
AMPLIO = ESTRICTO | {'CAR', 'NSH', 'ATL'}


def calido(eq): return eq in ESTRICTO
