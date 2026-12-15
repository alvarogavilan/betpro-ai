"""Sedes de los torneos ATP/WTA 2025-26 del fichero de cuotas (biblioteca_datos/tenis/cuotas_atp_wta_2025_2026.parquet).
SEDES[nombre] = (lat, lon, cubierta) con cubierta True/False, o 'wta'/'atp' si solo es cubierta para ese circuito; None = desconocido.
Copa Davis / Billie Jean King (sedes variables) quedan fuera."""
SEDES = {
    'Abu Dhabi': (24.454, 54.377, False), 'Acapulco': (16.853, -99.823, False), 'Adelaide': (-34.919, 138.611, False),
    'Almaty': (43.238, 76.946, True), 'Athens': (37.984, 23.728, 'atp'), 'Auckland': (-36.848, 174.763, False),
    'Austin': (30.267, -97.743, False), 'Australian Open': (-37.821, 144.978, False), 'Bad Homburg': (50.229, 8.618, False),
    'Barcelona': (41.393, 2.118, False), 'Basel': (47.560, 7.589, True), 'Bastad': (56.426, 12.854, False),
    'Beijing': (39.990, 116.390, False), 'Berlin': (52.490, 13.270, False), 'Bogota': (4.711, -74.072, False),
    'Brisbane': (-27.470, 153.026, False), 'Brussels': (50.850, 4.352, True), 'Bucharest': (44.426, 26.103, False),
    'Buenos Aires': (-34.570, -58.430, False), 'Charleston': (32.860, -79.900, False), 'Chengdu': (30.573, 104.066, False),
    'Chennai': (13.083, 80.270, False), 'Cincinnati': (39.349, -84.276, False), 'Cleveland': (41.499, -81.694, False),
    'Cluj-Napoca': (46.771, 23.624, True), 'Dallas': (32.840, -96.780, True), 'Delray Beach': (26.461, -80.073, False),
    'Doha': (25.286, 51.531, False), 'Dubai': (25.230, 55.350, False), 'Eastbourne': (50.768, 0.284, False),
    'Estoril': (38.705, -9.398, False), 'Finals - Riyadh': (24.713, 46.675, True), 'Finals - Riyadh - Play Offs': (24.713, 46.675, True),
    'Finals - Turin': (45.042, 7.651, True), 'Finals - Turin - Play Offs': (45.042, 7.651, True), 'French Open': (48.847, 2.250, False),
    'Geneva': (46.204, 6.143, False), 'Gstaad': (46.475, 7.284, False), 'Guadalajara': (20.659, -103.349, False),
    'Guangzhou': (23.129, 113.264, False), 'Halle': (52.060, 8.360, False), 'Hamburg': (53.580, 9.990, False),
    'Hangzhou': (30.274, 120.155, False), 'Hertogenbosch': (51.716, 5.365, False), 'Hobart': (-42.882, 147.327, False),
    'Hong Kong': (22.320, 114.170, False), 'Hopman Cup': (41.117, 16.872, False), 'Houston': (29.760, -95.370, False),
    'Iasi': (47.158, 27.601, False), 'Indian Wells': (33.724, -116.306, False), 'Jiujiang': (29.705, 116.001, False),
    'Kitzbuhel': (47.446, 12.392, False), 'Laver Cup': (37.768, -122.388, True), 'Linz': (48.306, 14.286, True),
    'Livesport Prague Open': (50.076, 14.438, False), 'London': (51.487, -0.212, False), 'Los Cabos': (23.050, -109.700, False),
    'Lyon': (45.764, 4.836, True), 'Madrid': (40.370, -3.688, False), 'Mallorca': (39.570, 2.650, False),
    'Marrakech': (31.629, -7.981, False), 'Marseille': (43.297, 5.370, True), 'Memphis': (35.150, -90.049, None),
    'Merida': (20.967, -89.623, False), 'Metz': (49.119, 6.176, True), 'Miami': (25.958, -80.239, False),
    'Monte Carlo': (43.750, 7.440, False), 'Monterrey': (25.686, -100.316, False), 'Montpellier': (43.611, 3.877, True),
    'Montreal': (45.502, -73.567, False), 'Munich': (48.137, 11.576, False), 'Next Gen Finals - Jeddah': (21.543, 39.173, True),
    'Next Gen Finals - Jeddah - Play Offs': (21.543, 39.173, True), 'Ningbo': (29.868, 121.544, False), 'Nottingham': (52.954, -1.150, False),
    'Osaka': (34.694, 135.502, False), 'Ostrava': (49.820, 18.262, True), 'Paris': (48.839, 2.379, True),
    'Rabat': (34.020, -6.841, False), 'Rio de Janeiro': (-22.970, -43.180, False), 'Rome': (41.933, 12.455, False),
    'Rotterdam': (51.924, 4.478, True), 'Rouen': (49.443, 1.099, True), 'Santiago': (-33.449, -70.669, False),
    'Sao Paulo': (-23.550, -46.633, False), 'Seoul': (37.567, 126.978, False), 'Shanghai': (31.040, 121.360, False),
    'Singapore': (1.300, 103.870, True), 'Stockholm': (59.329, 18.069, True), 'Strasbourg': (48.573, 7.752, False),
    'Stuttgart': (48.776, 9.183, 'wta'), 'Tokyo': (35.676, 139.650, False), 'Toronto': (43.770, -79.510, False),
    'US Open': (40.750, -73.846, False), 'US Open - WIC': (40.750, -73.846, False), 'Umag': (45.432, 13.520, False),
    'United Cup': (-33.869, 151.209, False), 'United Cup - Play Offs': (-33.869, 151.209, False), 'Vienna': (48.208, 16.374, True),
    'Washington': (38.958, -77.038, False), 'Wimbledon': (51.434, -0.214, False), 'Winston-Salem': (36.100, -80.244, False),
    'Wuhan': (30.593, 114.305, False),
}


def cubierta(nombre, tour):
    s = SEDES.get(nombre)
    if not s: return None
    c = s[2]
    if c in ('atp', 'wta'): return c == tour
    return c
