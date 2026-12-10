"""Pago anticipado en NBA (20 puntos), MLB (5 carreras) y NHL (3 goles), apostando a moneyline.

Cuotas: cierre de sportsbookreviewsonline (SBR; release biblioteca-datos: sbr__html.zip, sbr__todos.zip). Bet365 da algo
más de margen en EE. UU., así que también se muestra la sensibilidad con la cuota recortada un 1,5 %.
Ventaja máxima:
  NBA  jugada a jugada de stats.nba.com (HF cdechoch/nba-data-archive, per_season/nbastats) → exacta. Se descarga y se
       resume con --nba-pbp <dir> (deja lead_<temporada>.csv con la máxima ventaja local/visitante por GAME_ID).
  MLB  marcador por entradas de SBR → exacta (en media entrada solo anota un equipo, así que la ventaja máxima se alcanza
       al final de alguna media entrada). Las entradas extra no vienen: cota inferior en esos partidos.
  NHL  minuto de cada gol (HF jjerlee/nhl-analytics, biblioteca_datos/nhl) → exacta, 2013-14 en adelante.
Uso: python3 -I us_deportes.py <dir sbr_html> <dir sbr xlsx> <dir lead nba> <dir salida>
"""
import glob, json, os, re, sys
import numpy as np, pandas as pd

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.abspath(os.path.join(AQUI, '..', '..', '..'))
sys.path.insert(0, AQUI); sys.path.insert(0, os.path.join(RAIZ, 'scripts', 'comite', 'sobrerreaccion'))
import comun as C          # noqa: E402
import datos as D          # noqa: E402

UMBRAL = {'nba': 20, 'mlb': 5, 'nhl': 3}


def mapa_nombres(sbr, ref, k_sbr, k_ref):
    """Aprende nombre SBR → código de la otra fuente cruzando por fecha y marcador."""
    m = sbr.merge(ref, on=['fecha', 'pl', 'pv'])
    out = {}
    for lado in ('loc', 'vis'):
        for a, g in m.groupby(lado + k_sbr):
            out[a] = g[lado + k_ref].value_counts().idxmax()
    return out


def filas(df, umbral):
    """Una fila por partido y lado. df: fecha, ml_l, ml_v, pl, pv, max_l, max_v."""
    R = []
    for lado, o in (('local', 'v'), ('visitante', 'l')):
        s = 'l' if lado == 'local' else 'v'
        x = pd.DataFrame(dict(fecha=df.fecha, lado=lado, cuota=C.americana(df['ml_' + s]),
                              gana=(df['p' + s] > df['p' + o]).values, dispara=(df['max_' + s] >= umbral).values,
                              margen_final=(df['p' + s] - df['p' + o]).values))
        R.append(x)
    R = pd.concat(R, ignore_index=True)
    R = R[np.isfinite(R.cuota) & (R.cuota > 1.01)]
    R['banda'] = R.cuota.map(C.banda)
    R['dispara'] = R.dispara.astype(bool); R['gana'] = R.gana.astype(bool)
    return R


def nba(dir_html, dir_lead):
    s = D.limpiar_precios(D.sbr_spread(dir_html, 'nba', ['1st', '2nd', '3rd', '4th']))
    q = pd.read_parquet(os.path.join(RAIZ, 'biblioteca_datos', 'nba', 'nba_cuartos_1996_2025.parquet'))
    q = q.rename(columns={'home_pts': 'pl', 'away_pts': 'pv'}); q['fecha'] = pd.to_datetime(q.date)
    q = q[q.fecha >= '2007-09-01']
    mp = mapa_nombres(s.rename(columns={'loc': 'loc_s', 'vis': 'vis_s'}), q.rename(columns={'home': 'loc_q', 'away': 'vis_q'}), '_s', '_q')
    s['home'] = s['loc'].map(mp); s['away'] = s['vis'].map(mp)
    L = pd.concat([pd.read_csv(f) for f in glob.glob(os.path.join(dir_lead, 'lead_*.csv'))]).rename(columns={'GAME_ID': 'game_id'})
    q = q.merge(L, on='game_id')
    # comprobación de signo: el que acaba ganando tiene que haber ido por delante alguna vez
    ok = ((q.pl > q.pv) & (q.maxh > 0)) | ((q.pv > q.pl) & (q.maxa > 0))
    m = s.merge(q[['fecha', 'home', 'away', 'maxh', 'maxa', 'pl', 'pv']], on=['fecha', 'home', 'away', 'pl', 'pv'])
    m = m.rename(columns={'maxh': 'max_l', 'maxa': 'max_v'})
    return filas(m, UMBRAL['nba']), dict(sbr=len(s), con_jugada_a_jugada=len(m), signo_ok=float(ok.mean()))


def mlb(dir_xlsx):
    R = []
    for f in sorted(glob.glob(os.path.join(dir_xlsx, 'mlb-odds-*.xlsx'))):
        y0 = int(re.search(r'(\d{4})', os.path.basename(f)).group(1)); d = pd.read_excel(f)
        d['fe'] = D.fechas(d.Date, y0, True)
        inn = [c for c in ('1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th') if c in d.columns]
        for a, b in D.pares(d):
            if a.VH != 'V' or b.VH != 'H': continue
            pv, pl = D.num(a.Final), D.num(b.Final)
            if np.isnan(pv) or np.isnan(pl) or pd.isna(a.fe): continue
            rv = [D.num(a[c]) for c in inn]; rl = [D.num(b[c]) for c in inn]
            rv = [0 if np.isnan(x) else x for x in rv]; rl = [0 if np.isnan(x) else x for x in rl]
            cv = cl = 0; mv = ml = 0
            for i in range(len(inn)):
                cv += rv[i]; mv = max(mv, cv - cl)      # alta: anota el visitante
                cl += rl[i]; ml = max(ml, cl - cv)      # baja: anota el local
            mv = max(mv, pv - pl); ml = max(ml, pl - pv)  # entradas extra: al menos la diferencia final
            R.append(dict(fecha=a.fe, pl=pl, pv=pv, ml_l=D.num(b.Close), ml_v=D.num(a.Close), max_l=ml, max_v=mv,
                          suma_ok=(abs(sum(rv) - pv) < .5 and abs(sum(rl) - pl) < .5)))
    m = D.limpiar_precios(pd.DataFrame(R))
    return filas(m, UMBRAL['mlb']), dict(sbr=len(m), entradas_suman_final=float(m.suma_ok.mean()))


def max_nhl(gm):
    h = a = mh = ma = 0
    for t in str(gm).split(';'):
        if not t: continue
        if t[0] == 'h': h += 1
        elif t[0] == 'a': a += 1
        mh = max(mh, h - a); ma = max(ma, a - h)
    return mh, ma


def nhl(dir_html):
    s = D.limpiar_precios(D.sbr_nhl(dir_html))
    n = pd.read_parquet(os.path.join(RAIZ, 'biblioteca_datos', 'nhl', 'nhl_partidos_periodos_2013_2026.parquet'))
    n['fecha'] = pd.to_datetime(n.game_date)
    mx = n.goles_min.map(max_nhl); n['max_l'] = [x[0] for x in mx]; n['max_v'] = [x[1] for x in mx]
    n['pl'] = n.home_score; n['pv'] = n.away_score
    reg = n[n.period_ending == 'REG']
    mp = mapa_nombres(s.rename(columns={'loc': 'loc_s', 'vis': 'vis_s'}),
                      reg.rename(columns={'home_team': 'loc_q', 'away_team': 'vis_q'})[['fecha', 'pl', 'pv', 'loc_q', 'vis_q']], '_s', '_q')
    s['home'] = s['loc'].map(mp); s['away'] = s['vis'].map(mp)
    n['ganador_l'] = n.winning_team == n.home_team
    m = s.merge(n[['fecha', 'home_team', 'away_team', 'max_l', 'max_v', 'ganador_l']].rename(columns={'home_team': 'home', 'away_team': 'away'}),
                on=['fecha', 'home', 'away'])
    # el resultado (con prórroga y penaltis) se toma de SBR; se comprueba contra el ganador de jjerlee
    acuerdo = float(((m.pl > m.pv) == m.ganador_l).mean())
    return filas(m, UMBRAL['nhl']), dict(sbr=len(s), con_minutos_de_gol=len(m), ganador_coincide=acuerdo)


def analizar(nombre, R, info, sal):
    out = {'datos': info, 'n_apuestas': int(len(R)), 'desde': str(R.fecha.min())[:10], 'hasta': str(R.fecha.max())[:10]}
    out['p_dispara_y_no_gana'] = float((R.dispara & ~R.gana).mean())
    T = C.tabla_teoria(R, ['banda', 'lado'])
    T2 = C.tabla_teoria(R, ['banda'])
    # sensibilidad: Bet365 con ~1,5 % más de margen que el cierre de SBR
    R2 = R.assign(cuota=1 + (R.cuota - 1) * 0.985)
    T3 = C.tabla_teoria(R2, ['banda'])
    P, pinfo = C.prueba_ciega(R, ['banda', 'lado'])
    out['prueba_ciega'] = pinfo
    for k, t in (('teoria_banda_lado', T), ('teoria_banda', T2), ('teoria_banda_margen_b365', T3), ('ciega', P)):
        C.fmt(t).to_csv(os.path.join(sal, f'{nombre}_{k}.csv'), index=False)
        print(f'\n== {nombre} {k} =='); print(C.fmt(t).to_string(index=False))
    print(json.dumps(out, indent=1, default=str))
    return out


def main():
    dh, dx, dl, sal = sys.argv[1:5]
    os.makedirs(sal, exist_ok=True)
    res = {}
    for nombre, fn in (('nba', lambda: nba(dh, dl)), ('mlb', lambda: mlb(dx)), ('nhl', lambda: nhl(dh))):
        R, info = fn()
        res[nombre] = analizar(nombre, R, info, sal)
    with open(os.path.join(sal, 'us_resumen.json'), 'w') as f: json.dump(res, f, indent=1, default=str)


if __name__ == '__main__':
    main()
