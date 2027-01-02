"""Regla «pista neutral donde se anota menos de lo que dice la línea → Menos» (aprobada el 26/12/2026, PROTOCOLO.md).
Memoria de cada pista = Σ(puntos − línea de cierre) de sus partidos neutrales anteriores, vida media 2 años, encogida S/(N+10). Apuesta si ≤ UMBRAL.
Lo llama papel_ncaab_arbitros.py en cada vuelta. Construir el estado desde el histórico: pistas.py inicial <ncaab.pkl> <salida.json>"""
import json, os, sys
from datetime import date, datetime, timedelta, timezone
K, VM, UMBRAL, HORAS, MARGEN_MIN = 10, 730, -3.19, 40, 15   # 26/12: de 22 a 40 h, en cuanto hay línea: la de apertura rinde 3,4 puntos más que la de cierre (761 partidos, z 2,55; ncaab_tercera)


def memoria(H, sede, d):
    h = H.get(str(sede))
    if not h:
        return None
    w = .5 ** ((d - date.fromisoformat(h[2])).days / VM)
    return h[0] * w / (h[1] * w + K)


def sumar(H, sede, d, z):
    s, n, f = H.get(str(sede), [0., 0., str(d)]); w = .5 ** ((d - date.fromisoformat(f)).days / VM)
    H[str(sede)] = [round(s * w + max(-45, min(45, z)), 4), round(n * w + 1, 4), str(d)]


def mirar(e):
    """partido del marcador de ESPN → lo que hace falta; None si no es pista neutral"""
    c = (e.get('competitions') or [{}])[0]; v = c.get('venue') or {}
    if not c.get('neutralSite') or not v.get('id'):
        return None
    eq = {t.get('homeAway'): dict(id=(t.get('team') or {}).get('id'), nom=(t.get('team') or {}).get('displayName'), pts=float(t.get('score') or 0)) for t in c.get('competitors') or []}
    st = (e.get('status') or {}).get('type') or {}
    return dict(id=str(e['id']), inicio=e['date'], sede=str(v['id']), pista=v.get('fullName'), ciudad=(v.get('address') or {}).get('city'), eq=eq, estado=st.get('state'), fin=bool(st.get('completed')))


def vuelta(dir_, hoy, ahora, scoreboard, lineas, anexar, leer, base):
    """pone la memoria al día y devuelve los picks nuevos de las próximas horas (los apunta en picks_pista.jsonl)"""
    f = os.path.join(dir_, 'estado_pista.json'); E = json.load(open(f if os.path.exists(f) else base)); d = date.fromisoformat(E['ultimo']) + timedelta(days=1)
    while d < min(hoy, (ahora - timedelta(hours=9)).date()):   # el día se cierra a las 4:00 de Nueva York: antes aún se juega en el oeste
        for x in filter(None, map(mirar, scoreboard(d))):
            tot = sum(t['pts'] for t in x['eq'].values())
            if x['fin'] and tot >= 70:
                L = (lineas(x['id'], [])['pre'] or {}).get('total')
                if L and 90 <= L <= 220:
                    sumar(E['H'], x['sede'], d, tot - L)
        E['ultimo'] = str(d); d += timedelta(days=1); json.dump(E, open(f, 'w'), separators=(',', ':'))
    ya = {p['id'] for p in leer('picks_pista.jsonl')}; nuevos = []
    for q in (0, 1):
        dia = hoy + timedelta(days=q)
        for x in filter(None, map(mirar, scoreboard(dia))):
            falta = datetime.fromisoformat(x['inicio'].replace('Z', '+00:00')) - ahora
            if x['id'] in ya or x['estado'] != 'pre' or not timedelta(minutes=MARGEN_MIN) < falta < timedelta(hours=HORAS):
                continue
            m = memoria(E['H'], x['sede'], dia)
            if m is None or m > UMBRAL:
                continue
            L = lineas(x['id'], [])['pre'] or {}
            if L.get('total') and 90 <= L['total'] <= 220:
                nuevos.append(dict(id=x['id'], t=round(ahora.timestamp()), inicio=x['inicio'], sede=x['sede'], pista=x['pista'], ciudad=x['ciudad'], memoria=round(m, 2), linea_pre=L, local=x['eq'].get('home'), visitante=x['eq'].get('away'))); ya.add(x['id'])
    anexar('picks_pista.jsonl', nuevos)
    return nuevos


if __name__ == '__main__':
    import pandas as pd
    D = pd.read_pickle(sys.argv[2]); D['pts'] = D.ph + D.pa; ult = str(pd.to_datetime(D.fecha).max().date())
    D = D[D.to.between(90, 220) & (D.pts >= 70) & D.neu.astype(bool) & D.sede.notna()].sort_values(['fecha', 't']); H = {}
    for r in D.itertuples():
        sumar(H, r.sede, pd.Timestamp(r.fecha).date(), r.pts - r.to)
    json.dump(dict(ultimo=ult, H=H), open(sys.argv[3], 'w'), separators=(',', ':')); bajas = {k: round(memoria(H, k, date(2026, 12, 26)), 2) for k in H}
    print(ult, len(H), 'pistas;', sum(v <= UMBRAL for v in bajas.values()), 'por debajo del umbral')
