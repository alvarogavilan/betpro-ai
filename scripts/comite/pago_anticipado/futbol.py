"""Pago anticipado de Bet365 en fútbol: la apuesta 1X2 a un equipo se paga como ganada si ese equipo llega a ir 2 goles
arriba en algún momento ("2 Goals Ahead Early Payout").

Datos:
  - cuotas: football-data.co.uk (biblioteca_datos/futbol/fd_europa_2005_2027.parquet): B365H/A (antes del partido,
    viernes o martes), B365CH/CA (cierre, 2019-20+), PSCH/PSCA (Pinnacle cierre, 2012-13 a ene-2026), BFECH/BFECA
    (Betfair Exchange cierre, 2024-25+).
  - orden de los goles: ESPN (scoreboard día a día; workflow pago-anticipado.yml → release biblioteca-datos,
    pago_anticipado__espn_<liga>.jsonl.gz) y, para nov-dic 2026, la biblioteca viva (datos/espn_futbol).
    Solo importa el ORDEN de los goles (quién marcó cada uno), no el minuto.
Cruce ESPN ↔ football-data: por división, fecha (±1 día) y nombres; el diccionario de nombres se aprende votando con
los partidos que coinciden en fecha y marcador.

Uso: python3 -I futbol.py <dir con pago_anticipado__espn_*.jsonl.gz> <dir salida> [dir biblioteca-viva espn_futbol]
"""
import glob, gzip, json, os, sys
from collections import Counter, defaultdict
import numpy as np, pandas as pd

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.abspath(os.path.join(AQUI, '..', '..', '..'))
sys.path.insert(0, AQUI)
import comun as C  # noqa: E402

DIV = {'eng.1': 'E0', 'eng.2': 'E1', 'eng.3': 'E2', 'eng.4': 'E3', 'eng.5': 'EC', 'sco.1': 'SC0', 'sco.2': 'SC1',
       'ger.1': 'D1', 'ger.2': 'D2', 'ita.1': 'I1', 'ita.2': 'I2', 'esp.1': 'SP1', 'esp.2': 'SP2', 'fra.1': 'F1',
       'fra.2': 'F2', 'ned.1': 'N1', 'bel.1': 'B1', 'por.1': 'P1', 'tur.1': 'T1', 'gre.1': 'G1'}
COMISION = 0.02


def leer_espn(dir_hist, dir_viva=None):
    R = []
    for f in glob.glob(os.path.join(dir_hist, 'pago_anticipado__espn_*.jsonl.gz')):
        liga = os.path.basename(f)[len('pago_anticipado__espn_'):-len('.jsonl.gz')]
        for l in gzip.open(f, 'rt'):
            o = json.loads(l)
            R.append(dict(Div=DIV[liga], id=o['id'], f=o['f'], l=o['l'], v=o['v'], gl=o['gl'], gv=o['gv'],
                          seq=''.join(g[1] for g in o['g'])))
    if dir_viva:
        for f in glob.glob(os.path.join(dir_viva, '*.jsonl')):
            for l in open(f):
                o = json.loads(l); liga = o['liga']
                if liga not in DIV or not o.get('terminado'): continue
                R.append(dict(Div=DIV[liga], id=o['id'].split(':')[-1], f=o['fecha'], l=o['local'], v=o['visitante'],
                              gl=o['gl'], gv=o['gv'], seq=''.join(g['equipo'] for g in o.get('goles') or [])))
    E = pd.DataFrame(R).drop_duplicates(['Div', 'id'], keep='last')
    # fecha local aproximada (ESPN va en UTC; un partido a las 23:00 UTC en Turquía sigue siendo ese día)
    E['fecha'] = pd.to_datetime(E.f, utc=True).dt.tz_localize(None).dt.normalize()
    # el orden vale solo si están todos los goles y cada equipo tiene los suyos (ESPN atribuye el gol en propia al
    # equipo beneficiado; en 2009-10 hay registros corruptos que así se descartan)
    E['completo'] = (E.seq.str.len() == (E.gl + E.gv)) & (E.seq.str.count('l') == E.gl)
    return E


def aprender_nombres(F, E):
    votos = defaultdict(Counter)
    for dd in (0, -1, 1):
        e = E.assign(fecha=E.fecha + pd.Timedelta(days=dd))
        m = F.merge(e, left_on=['Div', 'Date', 'FTHG', 'FTAG'], right_on=['Div', 'fecha', 'gl', 'gv'])
        for r in m[['Div', 'HomeTeam', 'l', 'AwayTeam', 'v']].itertuples(index=False):
            votos[(r.Div, r.HomeTeam)][r.l] += 1; votos[(r.Div, r.AwayTeam)][r.v] += 1
    mapa = {}
    for k, c in votos.items():
        nom, n = c.most_common(1)[0]
        if n >= 3 and n >= 0.4 * sum(c.values()): mapa[k] = nom
    return mapa


def cruzar(F, E):
    mapa = aprender_nombres(F, E)
    F = F.copy()
    F['l'] = [mapa.get((d, t)) for d, t in zip(F.Div, F.HomeTeam)]
    F['v'] = [mapa.get((d, t)) for d, t in zip(F.Div, F.AwayTeam)]
    out = []
    usados = set()
    resto = F
    for dd in (0, -1, 1, -2, 2):
        e = E.assign(fecha=E.fecha + pd.Timedelta(days=dd))
        m = resto.merge(e[['Div', 'fecha', 'l', 'v', 'gl', 'gv', 'seq', 'completo', 'id']], left_on=['Div', 'Date', 'l', 'v'],
                        right_on=['Div', 'fecha', 'l', 'v'])
        m = m[~m.id.isin(usados)]
        usados |= set(m.id); out.append(m)
        resto = resto[~resto.idx.isin(m.idx)]
    M = pd.concat(out, ignore_index=True).drop_duplicates('idx')
    M['marcador_ok'] = (M.gl == M.FTHG) & (M.gv == M.FTAG)
    return M, len(mapa)


def dos_arriba(seq):
    h = a = 0; uh = ua = False
    for s in seq:
        if s == 'l': h += 1
        else: a += 1
        if h - a >= 2: uh = True
        if a - h >= 2: ua = True
    return uh, ua


def filas(M):
    R = []
    tr = [dos_arriba(s) for s in M.seq]
    M = M.assign(sube_l=[t[0] for t in tr], sube_v=[t[1] for t in tr])
    for lado, s, o, res in (('local', 'H', 'A', 'H'), ('visitante', 'A', 'H', 'A')):
        x = pd.DataFrame(dict(fecha=M.Date, Div=M.Div, Season=M.Season, lado=lado,
                              cuota=M['B365' + s].values, cuota_c=M['B365C' + s].values,
                              ps_c=M['PSC' + s].values, ps_cd=M['PSCD'].values, ps_co=M['PSC' + o].values,
                              ps=M['PS' + s].values, psd=M['PSD'].values, pso=M['PS' + o].values,
                              bfe_c=M['BFEC' + s].values, bfe_cd=M['BFECD'].values, bfe_co=M['BFEC' + o].values,
                              gana=(M.FTR == res).values,
                              dispara=(M.sube_l if lado == 'local' else M.sube_v).values.astype(bool)))
        R.append(x)
    R = pd.concat(R, ignore_index=True)
    for c in R.columns:
        if R[c].dtype == np.float32: R[c] = R[c].astype(float)
    R = R[np.isfinite(R.cuota) & (R.cuota > 1.01)].copy()
    R['banda'] = R.cuota.map(C.banda)
    R['gana'] = R.gana.astype(bool)
    # probabilidad justa de Pinnacle (cierre si hay; si no, la previa) para separar «cuota base» de «promo»
    pc = 1 / R.ps_c; tot = pc + 1 / R.ps_cd + 1 / R.ps_co
    pp = 1 / R.ps; totp = pp + 1 / R.psd + 1 / R.pso
    pb = 1 / R.bfe_c; totb = pb + 1 / R.bfe_cd + 1 / R.bfe_co
    R['p_justa'] = np.where(np.isfinite(tot), pc / tot, np.where(np.isfinite(totp), pp / totp, pb / totb))
    return R


def lay(R, col_lay, spread=0.0, col_back='cuota'):
    """Back a Bet365 (stake 1) + lay al cierre del exchange con 2 % de comisión. Devuelve P&L por partido.
    Con lay ajustado (stake O/(L-c)) el resultado es el mismo gane o pierda el equipo (pérdida cualificante) salvo cuando
    salta la promo y el equipo no gana: entonces se cobran las dos patas (+O sobre la pérdida cualificante)."""
    O = R[col_back].values; L = R[col_lay].values * (1 + spread)
    ls = O / (L - COMISION)
    gana = R.gana.values; disp = R.dispara.values
    pnl = np.where(gana, O - 1 - ls * (L - 1), np.where(disp, O - 1 + ls * (1 - COMISION), -1 + ls * (1 - COMISION)))
    return pnl


def main():
    dir_hist, sal = sys.argv[1:3]; dir_viva = sys.argv[3] if len(sys.argv) > 3 else None
    os.makedirs(sal, exist_ok=True)
    F = pd.read_parquet(os.path.join(RAIZ, 'biblioteca_datos', 'futbol', 'fd_europa_2005_2027.parquet'))
    F = F[F.Div.isin(DIV.values())].copy()
    F['Date'] = pd.to_datetime(F.Date).dt.normalize(); F['idx'] = np.arange(len(F))
    for c in ('BFECH', 'BFECD', 'BFECA', 'B365CH', 'B365CA', 'PSCH', 'PSCD', 'PSCA', 'PSH', 'PSD', 'PSA'):
        if c not in F: F[c] = np.nan
    E = leer_espn(dir_hist, dir_viva)
    info = {'espn_partidos': int(len(E)), 'espn_con_todos_los_goles': float(E.completo.mean())}
    info['espn_por_liga'] = E.groupby('Div').agg(n=('id', 'size'), completo=('completo', 'mean'), desde=('fecha', 'min')).astype(str).to_dict('index')
    M, nmap = cruzar(F[F.Date >= E.fecha.min() - pd.Timedelta(days=3)], E)
    info['equipos_mapeados'] = nmap; info['fd_en_periodo'] = int((F.Date >= E.fecha.min()).sum())
    info['cruzados'] = int(len(M)); info['marcador_coincide'] = float(M.marcador_ok.mean())
    M = M[M.marcador_ok & M.completo]
    info['validos'] = int(len(M))
    # temporadas en las que ESPN tiene el orden de goles en la mayoría de partidos
    R = filas(M)
    info['apuestas'] = int(len(R)); info['desde'] = str(R.fecha.min())[:10]; info['hasta'] = str(R.fecha.max())[:10]
    info['p_dispara_y_no_gana'] = float((R.dispara & ~R.gana).mean())
    print(json.dumps(info, indent=1, default=str))
    R.to_parquet(os.path.join(sal, 'futbol_apuestas.parquet'))

    def guardar(t, nombre):
        t = C.fmt(t); t.to_csv(os.path.join(sal, nombre + '.csv'), index=False)
        print(f'\n== {nombre} =='); print(t.to_string(index=False))

    guardar(C.tabla_teoria(R, ['banda', 'lado']), 'futbol_teoria_banda_lado')
    guardar(C.tabla_teoria(R, ['banda']), 'futbol_teoria_banda')
    guardar(C.tabla_teoria(R, ['Div', 'banda']), 'futbol_teoria_liga_banda')
    guardar(C.tabla_teoria(R.assign(temporada=R.Season.str[:4]), ['temporada', 'banda']), 'futbol_teoria_temporada_banda')
    # cuota de cierre de Bet365 (2019-20+)
    Rc = R[np.isfinite(R.cuota_c) & (R.cuota_c > 1.01)].assign(cuota=lambda d: d.cuota_c)
    Rc['banda'] = Rc.cuota.map(C.banda)
    guardar(C.tabla_teoria(Rc, ['banda', 'lado']), 'futbol_teoria_cierre_b365_banda_lado')
    # cuota base frente a Pinnacle: ROI esperado con probabilidad justa (sin ruido de resultados)
    Rp = R[np.isfinite(R.p_justa)].copy()
    t = []
    for k, x in Rp.groupby(['banda', 'lado'], observed=True):
        base = (x.p_justa * x.cuota - 1).mean()                 # EV sin promo si Pinnacle es la probabilidad real
        prom = ((x.dispara & ~x.gana) * x.cuota).mean()         # lo que suma la promo (observado)
        if len(x) < 30: continue
        t.append(dict(banda=k[0], lado=k[1], n=len(x), ev_base_vs_pinnacle=base, aporte_promo=prom, ev_total_teorico=base + prom))
    guardar(pd.DataFrame(t), 'futbol_base_vs_promo_pinnacle')
    # prueba ciega: banda × lado (global) y banda × lado × liga
    for segs, nombre in ((['banda', 'lado'], 'futbol_ciega_banda_lado'), (['Div', 'banda', 'lado'], 'futbol_ciega_liga_banda_lado')):
        P, pinfo = C.prueba_ciega(R, segs)
        guardar(P[P.elegido] if segs[0] == 'Div' and len(P) else P, nombre)
        print(json.dumps(pinfo, indent=1)); info[nombre] = pinfo
    # variante exchange: lay al cierre de Betfair (2024-25+) y, como aproximación, al cierre de Pinnacle
    t = []
    for back, col, nom in (('cuota', 'bfe_c', 'B365 previa / Betfair cierre'), ('cuota_c', 'bfe_c', 'B365 cierre / Betfair cierre'),
                           ('cuota', 'ps_c', 'B365 previa / Pinnacle cierre (aprox.)'), ('cuota_c', 'ps_c', 'B365 cierre / Pinnacle cierre (aprox.)')):
        x = R[np.isfinite(R[col]) & (R[col] > 1.01) & np.isfinite(R[back]) & (R[back] > 1.01)]
        x = x.assign(banda=x[back].map(C.banda))
        for k, y in x.groupby(['banda'], observed=True):
            if len(y) < 30: continue
            for sp in (0.0, 0.01):
                p = lay(y, col, sp, back); disp = (y.dispara & ~y.gana).values
                t.append(dict(back_lay=nom, spread_lay=sp, banda=k[0], n=len(y), ev_por_unidad=p.mean(),
                              perdida_cualificante=np.median(p[~disp]), ganancia_si_dispara=np.mean(p[disp]) if disp.any() else np.nan,
                              p_dispara_no_gana=disp.mean(), z=p.mean() / (p.std(ddof=1) / np.sqrt(len(p)))))
    guardar(pd.DataFrame(t), 'futbol_lay_exchange')
    # filtro de precio (lo que hace el matched betting): solo cuando la cuota de Bet365 al cierre está cerca de la del
    # exchange (pérdida cualificante ≥ umbral). Back solo y back+lay, con 0 y 1 % de diferencia back/lay.
    x = R[np.isfinite(R.bfe_c) & (R.bfe_c > 1.01) & np.isfinite(R.cuota_c) & (R.cuota_c > 1.01)].sort_values('fecha')
    x = x.assign(ql=x.cuota_c * (1 - COMISION) / (x.bfe_c - COMISION) - 1)
    t = []
    n = len(x); cortes = (x.fecha.iloc[int(n * .5)], x.fecha.iloc[int(n * .75)])
    for thr in (-0.01, -0.02, -0.03, -0.05):
        for sp in (0.0, 0.01):
            for modo in ('back+lay', 'solo back'):
                fila = dict(umbral_qloss=thr, spread_lay=sp, modo=modo)
                for tramo, y in (('todo', x), ('train', x[x.fecha < cortes[0]]), ('choose', x[(x.fecha >= cortes[0]) & (x.fecha < cortes[1])]),
                                 ('blind', x[x.fecha >= cortes[1]])):
                    y = y[y.cuota_c * (1 - COMISION) / (y.bfe_c * (1 + sp) - COMISION) - 1 >= thr]
                    pnl = lay(y, 'bfe_c', sp, 'cuota_c') if modo == 'back+lay' else np.where(y.gana | y.dispara, y.cuota_c - 1, -1.0)
                    fila[f'n_{tramo}'] = len(y); fila[f'roi_{tramo}'] = pnl.mean() if len(y) else np.nan
                    fila[f'z_{tramo}'] = pnl.mean() / (pnl.std(ddof=1) / np.sqrt(len(y))) if len(y) > 2 else np.nan
                fila['pasa_ciega'] = bool(fila['roi_train'] > 0 and fila['roi_choose'] > 0 and fila['z_train'] > 1 and fila['z_choose'] > 1
                                          and fila['roi_blind'] > 0 and fila['z_blind'] > 1.65 and fila['n_blind'] >= 80)
                t.append(fila)
    T = pd.DataFrame(t)
    for c in [c for c in T if c.startswith('roi_')]: T[c] = (100 * T[c]).round(1)
    for c in [c for c in T if c.startswith('z_')]: T[c] = T[c].round(2)
    T.to_csv(os.path.join(sal, 'futbol_filtro_precio_exchange.csv'), index=False)
    print('\n== futbol_filtro_precio_exchange (cortes', [str(c)[:10] for c in cortes], ') =='); print(T.to_string(index=False))
    with open(os.path.join(sal, 'futbol_resumen.json'), 'w') as f: json.dump(info, f, indent=1, default=str)


if __name__ == '__main__':
    main()
