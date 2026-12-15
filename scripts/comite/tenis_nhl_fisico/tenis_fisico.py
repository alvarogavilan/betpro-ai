"""Comité · ventajas físicas en tenis (ATP + WTA, dic-2024 … nov-2026).
Datos: biblioteca_datos/tenis/cuotas_atp_wta_2025_2026.parquet (esquema Sackmann + hora de inicio UTC + cierre de ~21 casas:
probabilidad justa de cierre, cuota máxima y margen medio) y tiempo horario de Open-Meteo en la sede (descarga_tiempo_tenis.py).
tennis-data.co.uk (Bet365/Pinnacle desde 2001) da 403 también desde GitHub Actions: no se ha podido usar.

Precio de la apuesta (ejecutable): «casa media» = cuota justa de cierre / (1 + margen medio del partido) ≈ precio de una casa
con el margen típico (Bet365 cobra en tenis un margen parecido, 5-7 %). Se informa también la cuota MÁXIMA del mercado (optimista).
Cada variante = lista de apuestas a un jugador (una por partido). Método: metodo.py (ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 %).
Uso: python3 tenis_fisico.py <tiempo_tenis.json.gz> > salida_tenis.txt"""
import sys, os, re, json, gzip
from collections import defaultdict
import numpy as np, pandas as pd
AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI); sys.path.insert(0, os.path.join(AQUI, '..', 'fisico_otros'))
from sedes_tenis import SEDES, cubierta  # noqa: E402
import metodo as M  # noqa: E402

RAIZ = os.path.join(AQUI, '..', '..', '..')
d = pd.read_parquet(os.path.join(RAIZ, 'biblioteca_datos/tenis/cuotas_atp_wta_2025_2026.parquet'))
d['tour'] = d.fichero.str[:3]
d['t'] = pd.to_datetime(d.start_time_utc, utc=True)
d = d.sort_values(['t', 'match_num']).reset_index(drop=True)
TI = json.load(gzip.open(sys.argv[1])) if len(sys.argv) > 1 and os.path.exists(sys.argv[1]) else dict(elev={}, datos={})
ELEV, TIEMPO = TI['elev'], TI['datos']
print(f'partidos {len(d)} · con cierre {d.winner_close_prob.notna().sum()} · sedes con tiempo {len(ELEV)} · horas {len(TIEMPO)}')


def juegos(score):
    s = str(score); g = 0; sets = 0
    for a, b in re.findall(r'(\d+)-(\d+)', re.sub(r'\(\d+\)', '', s)):
        a, b = int(a), int(b)
        if a > 7 or b > 7:  # súper tie-break de dobles/mixto o error
            continue
        g += a + b; sets += 1
    return g, sets


def offset_h(lon): return lon / 15.0


# ------------------------------------------------------------------ estado por jugador (solo partidos ANTERIORES)
hist = defaultdict(list)   # id -> [dict(t, dia, torneo, tid, gana, juegos, sets, ret_propio, ronda, lon, minutos, aces, svpt)]
filas = []
for r in d.itertuples(index=False):
    g, ns = juegos(r.score)
    sc = str(r.score)
    ret = 'RET' in sc or 'DEF' in sc; wo = 'W/O' in sc or 'WO' == sc.strip()
    sede = SEDES.get(r.tourney_name)
    lon = sede[1] if sede else None
    dia = r.t.normalize()
    lados = []
    for P, O, gana in ((r.winner_id, r.loser_id, 1), (r.loser_id, r.winner_id, 0)):
        H = hist[P]
        f = {}
        prev = H[-1] if H else None
        f['dias'] = (r.t - prev['t']).total_seconds() / 86400 if prev else 99
        f['prev_juegos'] = prev['juegos'] if prev else np.nan
        f['prev_sets'] = prev['sets'] if prev else np.nan
        f['prev_min'] = prev['minutos'] if prev else np.nan
        f['prev_ret_propio'] = int(bool(prev and prev['ret_propio'] and (r.t - prev['t']).days <= 30))
        f['prev_ret_rival'] = int(bool(prev and prev['ret_rival'] and (r.t - prev['t']).days <= 7))
        # días seguidos jugando (incluido hoy): cadena de días consecutivos con partido
        dias_jug = sorted({x['dia'] for x in H[-12:]})
        k, dd = 1, dia - pd.Timedelta(days=1)
        while dd in dias_jug: k += 1; dd -= pd.Timedelta(days=1)
        f['seguidos'] = k
        f['juegos_3d'] = sum(x['juegos'] for x in H[-8:] if (r.t - x['t']).days < 3)
        primero = not (prev and prev['tid'] == r.tourney_id)
        f['primero'] = int(primero)
        # campeón la semana anterior: su último partido fue una final ganada de otro torneo hace ≤ 10 días
        f['campeon'] = int(bool(primero and prev and prev['ronda'] == 'F' and prev['gana'] and prev['tid'] != r.tourney_id and f['dias'] <= 10))
        f['finalista'] = int(bool(primero and prev and prev['ronda'] == 'F' and not prev['gana'] and prev['tid'] != r.tourney_id and f['dias'] <= 10))
        # cambio de huso (jet lag): primer o segundo partido del torneo, viene de una sede a ≥ 5 h y jugó hace ≤ 12 días
        ult_otro = next((x for x in reversed(H) if x['tid'] != r.tourney_id), None)
        n_aqui = sum(1 for x in H if x['tid'] == r.tourney_id)
        f['jetlag'] = int(bool(lon is not None and ult_otro and ult_otro['lon'] is not None and n_aqui <= 1
                              and abs(offset_h(lon) - offset_h(ult_otro['lon'])) >= 5 and (r.t - ult_otro['t']).days <= 12))
        f['jetlag_h'] = (offset_h(lon) - offset_h(ult_otro['lon'])) if (lon is not None and ult_otro and ult_otro['lon'] is not None) else np.nan
        sv = [(x['aces'], x['svpt']) for x in H[-25:] if x['svpt'] and x['svpt'] > 0 and x['aces'] is not None]
        f['ace_rate'] = sum(a for a, _ in sv) / sum(s for _, s in sv) if len(sv) >= 5 else np.nan
        f['n_hist'] = len(H)
        lados.append(f)
    # actualizar historiales
    for P, gana, pre in ((r.winner_id, 1, 'w'), (r.loser_id, 0, 'l')):
        try: aces = float(getattr(r, f'{pre}_ace')); svpt = float(getattr(r, f'{pre}_svpt'))
        except Exception: aces, svpt = None, None
        if aces is not None and (np.isnan(aces) or np.isnan(svpt)): aces, svpt = None, None
        if not wo:
            hist[P].append(dict(t=r.t, dia=dia, tid=r.tourney_id, gana=gana, juegos=g, sets=ns, ret_propio=bool(ret and not gana),
                                ret_rival=bool(ret and gana), ronda=r.round, lon=lon, minutos=r.minutes, aces=aces, svpt=svpt))
    if wo or pd.isna(r.winner_close_prob): continue
    # tiempo a la hora de inicio (media de la hora de inicio y la siguiente)
    hk = [TIEMPO.get(f'{r.tourney_name}|{(r.t + pd.Timedelta(hours=h)).strftime("%Y-%m-%dT%H")}') for h in (0, 1)]
    hk = [x for x in hk if x]
    tmp = np.mean([x[0] for x in hk]) if hk else np.nan
    hum = np.mean([x[1] for x in hk]) if hk else np.nan
    vie = np.mean([x[2] for x in hk]) if hk else np.nan
    rac = max([x[3] for x in hk]) if hk else np.nan
    margen = float(r.margin_pct) / 100 if pd.notna(r.margin_pct) else 0.06
    base = dict(t=r.t, tour=r.tour, torneo=r.tourney_name, superficie=r.surface, nivel=r.tourney_level, ronda=r.round, bo=r.best_of,
                cubierta=cubierta(r.tourney_name, r.tour), elev=ELEV.get(r.tourney_name, np.nan), temp=tmp, hum=hum, viento=vie, racha=rac,
                ret=int(ret))
    # dos filas, una por jugador (perspectiva: apostar a ESTE jugador)
    for i, (gana, pj) in enumerate(((1, r.winner_close_prob), (0, 1 - r.winner_close_prob))):
        yo, el = lados[i], lados[1 - i]
        fair = 1 / pj
        mejor = r.winner_best_close_odds if gana else r.loser_best_close_odds
        mano_y = r.winner_hand if gana else r.loser_hand; mano_e = r.loser_hand if gana else r.winner_hand
        alt_y = r.winner_ht if gana else r.loser_ht; alt_e = r.loser_ht if gana else r.winner_ht
        edad_y = r.winner_age if gana else r.loser_age; edad_e = r.loser_age if gana else r.winner_age
        fila = dict(base, partido=r.match_id, gana=gana, p=pj, q=fair / (1 + margen), q_max=mejor, mano=mano_y, mano_r=mano_e,
                    alt_d=(alt_y - alt_e) if pd.notna(alt_y) and pd.notna(alt_e) else np.nan,
                    edad_d=(edad_y - edad_e) if pd.notna(edad_y) and pd.notna(edad_e) else np.nan)
        for k, v in yo.items(): fila['y_' + k] = v
        for k, v in el.items(): fila['e_' + k] = v
        filas.append(fila)
X = pd.DataFrame(filas)
X['t'] = X.t.dt.tz_localize(None)
X['fav'] = (X.p > 0.5).astype(int)
X['ace_d'] = X.y_ace_rate - X.e_ace_rate
C1, C2 = M.cortes(X.t.unique())
print(f'filas (jugador-partido) {len(X)} · partidos {X.partido.nunique()} · cortes {pd.Timestamp(C1).date()} / {pd.Timestamp(C2).date()}')
print('ROI de referencia apostando a todos (casa media):', round(float((X.gana * X.q - 1).mean()), 4), '· favoritos', round(float((X[X.fav == 1].gana * X[X.fav == 1].q - 1).mean()), 4),
      '· no favoritos', round(float((X[X.fav == 0].gana * X[X.fav == 0].q - 1).mean()), 4))
print('cobertura: cubierta conocida', X.cubierta.notna().mean().round(3), '· tiempo', X.temp.notna().mean().round(3), '· altitud', X.elev.notna().mean().round(3),
      '· mano conocida', X.mano.isin(['L', 'R']).mean().round(3))

R = []


def var(fam, nombre, m, precio='q'):
    s = X[m.fillna(False) if hasattr(m, 'fillna') else m]
    s = s.sort_values('t').drop_duplicates('partido')   # una apuesta por partido
    ev = M.evaluar(s.t.values, s.gana.values, s[precio].values, C1, C2)
    ev.update(familia=fam, variante=nombre, roi_max=M.resumen(s.gana, s.q_max)[1] if len(s) > 1 else np.nan,
              roi_justo=M.resumen(s.gana, 1 / s.p)[1] if len(s) > 1 else np.nan)
    R.append(ev)


fuera = X.cubierta == False  # noqa: E712
LADOS = {'favorito': X.fav == 1, 'no_favorito': X.fav == 0, 'mas_alto(+5cm)': X.alt_d >= 5, 'mas_bajo(-5cm)': X.alt_d <= -5,
         'mas_aces(+2pp)': X.ace_d >= 0.02, 'menos_aces(-2pp)': X.ace_d <= -0.02}
# 1) altitud (exterior)
for u in (500, 1000):
    for ln, lm in LADOS.items():
        var('T1 altitud', f'≥{u} m · {ln}', fuera & (X.elev >= u) & lm)
# 2) pista cubierta
for ln, lm in LADOS.items():
    var('T2 cubierta', f'cubierta · {ln}', (X.cubierta == True) & lm)  # noqa: E712
# 3) viento a la hora del partido (exterior)
for u in (20, 25, 30):
    for ln, lm in LADOS.items():
        var('T3 viento', f'viento ≥{u} km/h · {ln}', fuera & (X.viento >= u) & lm)
    var('T3 viento', f'racha ≥{u + 15} km/h · no_favorito', fuera & (X.racha >= u + 15) & (X.fav == 0))
# 4) calor
for u in (30, 33):
    for ln, lm in {**LADOS, 'mas_joven(4+ años)': X.edad_d <= -4, 'mas_viejo(4+ años)': X.edad_d >= 4,
                   'rival_cansado(≥30 juegos prev)': (X.e_prev_juegos >= 30) & (X.e_dias <= 1.5)}.items():
        var('T4 calor', f'≥{u} °C · {ln}', fuera & (X.temp >= u) & lm)
    var('T4 calor', f'≥{u} °C · bo5 · no_favorito', fuera & (X.temp >= u) & (X.bo == 5) & (X.fav == 0))
# 5) cansancio: partido anterior largo (contra el cansado = apostar al rival)
for u in (28, 32, 36):
    var('T5 cansancio', f'rival jugó ≥{u} juegos ayer o antes de ayer (≤1,5 d) y yo <{u - 8}', (X.e_prev_juegos >= u) & (X.e_dias <= 1.5) & (X.y_prev_juegos < u - 8))
    var('T5 cansancio', f'rival ≥{u} juegos (≤1,5 d) · yo favorito', (X.e_prev_juegos >= u) & (X.e_dias <= 1.5) & (X.fav == 1))
    var('T5 cansancio', f'rival ≥{u} juegos (≤1,5 d) · yo no favorito', (X.e_prev_juegos >= u) & (X.e_dias <= 1.5) & (X.fav == 0))
for u in (3, 4):
    var('T5 cansancio', f'rival jugó {u}+ sets (bo5) el día anterior-2', (X.e_prev_sets >= u) & (X.e_dias <= 2.5) & (X.bo == 5) & (X.y_prev_sets < u))
for u in (40, 60):
    var('T5 cansancio', f'rival +{u} juegos más que yo en 3 días', (X.e_juegos_3d - X.y_juegos_3d) >= u / 2)
# 6) días seguidos jugando
for u in (3, 4, 5):
    var('T6 seguidos', f'rival {u}+ días seguidos, yo <{u}', (X.e_seguidos >= u) & (X.y_seguidos < u))
    var('T6 seguidos', f'rival {u}+ días seguidos · yo no favorito', (X.e_seguidos >= u) & (X.y_seguidos < u) & (X.fav == 0))
# 7) jet lag
var('T7 jetlag', 'rival cambia ≥5 h, yo no', (X.e_jetlag == 1) & (X.y_jetlag == 0))
var('T7 jetlag', 'rival cambia ≥5 h, yo no · no favorito', (X.e_jetlag == 1) & (X.y_jetlag == 0) & (X.fav == 0))
var('T7 jetlag', 'rival viaja al este ≥5 h, yo no', (X.e_jetlag == 1) & (X.e_jetlag_h >= 5) & (X.y_jetlag == 0))
var('T7 jetlag', 'rival viaja al oeste ≥5 h, yo no', (X.e_jetlag == 1) & (X.e_jetlag_h <= -5) & (X.y_jetlag == 0))
# 8) campeón la semana anterior (contra él)
var('T8 campeón previo', 'rival ganó el torneo anterior (1.er partido)', (X.e_campeon == 1))
var('T8 campeón previo', 'rival campeón previo · yo no favorito', (X.e_campeon == 1) & (X.fav == 0))
var('T8 campeón previo', 'rival finalista previo (1.er partido)', (X.e_finalista == 1))
var('T8 campeón previo', 'yo campeón previo (a favor)', (X.y_campeon == 1))
# 9) zurdo contra diestro
ZD = (X.mano == 'L') & (X.mano_r == 'R'); DZ = (X.mano == 'R') & (X.mano_r == 'L')
for sup in ('todas', 'Hard', 'Clay', 'Grass'):
    ms = (X.superficie == sup) if sup != 'todas' else True
    var('T9 zurdo', f'zurdo vs diestro · {sup}', ZD & ms)
    var('T9 zurdo', f'zurdo vs diestro · {sup} · no favorito', ZD & ms & (X.fav == 0))
    var('T9 zurdo', f'diestro vs zurdo · {sup}', DZ & ms)
# 10) retirada previa reciente
var('T10 retirada', 'rival se retiró en su último partido (≤30 d)', (X.e_prev_ret_propio == 1) & (X.y_prev_ret_propio == 0))
var('T10 retirada', 'rival retirado ≤30 d · yo no favorito', (X.e_prev_ret_propio == 1) & (X.y_prev_ret_propio == 0) & (X.fav == 0))
var('T10 retirada', 'rival retirado ≤30 d · yo favorito', (X.e_prev_ret_propio == 1) & (X.y_prev_ret_propio == 0) & (X.fav == 1))
var('T10 retirada', 'rival retirado y vuelve en ≤7 d', (X.e_prev_ret_propio == 1) & (X.e_dias <= 7))
var('T10 retirada', 'yo gané por retirada del rival (≤7 d) · a favor', (X.y_prev_ret_rival == 1))

D = M.informe(R, 'TENIS físico (precio casa media)')
print('\nPor familia (todas las variantes; ROI total a cuota justa (¿existe el efecto?), a casa media y a cuota máxima):')
with pd.option_context('display.width', 250, 'display.max_rows', 300, 'display.float_format', '{:.3f}'.format):
    print(D[['familia', 'variante', 'n', 'roi_justo', 'roi', 'roi_max', 'n_c', 'roi_c', 'z_c', 'pasa', 'aprueba']].to_string(index=False))
D.to_csv(os.path.join(AQUI, 'tenis_variantes.csv'), index=False)
ev = D[D.n_e >= 30]
print(f'\nRESUMEN TENIS: {len(D)} variantes ({len(ev)} evaluables) · pasan {int(D.pasa.sum())} (azar ~{len(ev) * 0.0256:.1f}) · '
      f'aprueban {int(D.aprueba.sum())} (azar ~{len(ev) * M.P_AZAR:.2f})')
