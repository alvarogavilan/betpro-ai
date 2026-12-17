"""Precio ejecutable antes del inicio en Polymarket (operaciones reales de tomador, data-api v2) para los mercados nicho.
Para cada mercado y lado: última COMPRA real de ese lado entre 6 h y 1 min antes del inicio (gi); si no hay, la venta del
lado contrario a (1 − p) no cuenta (solo compras reales). Se añade la comisión de tomador de Polymarket.
Devuelve {id_mercado: dict(ev, serie, mt, l, lados, res, gi, p=[p0, p1] (None si no hay compra), cuota=[c0, c1])}.
"""
import os, json, gzip, collections

AQUI = os.path.dirname(os.path.abspath(__file__))


def comision(p, fee):
    if not fee: return 0.0
    r, e = fee
    return p * r * (p * (1 - p)) ** e


def familia(serie):
    s = str(serie or '')
    return 'kbo' if s == 'kbo' else 'npb' if s == 'npb' else 'wnba' if s == 'wnba' else 'dardos' if s == 'pdcdarts' else \
        'balonmano' if s.startswith('hb') else 'voley' if s.startswith('vb') else None


def cargar(dir_datos, antes_h=6):
    M = {}
    for l in gzip.open(os.path.join(AQUI, 'catalogo_poly_nicho.jsonl.gz'), 'rt'):
        e = json.loads(l)
        for m in e['m']:
            gi = m['gi'] or e['ini']
            M[m['id']] = dict(ev=e['ev'], t=e['t'], serie=e['serie'], fam=familia(e['serie']), mt=m['mt'] or '-', l=m['l'], lados=m['lados'],
                              res=m['res'], gi=gi, fee=m['fee'], q=m['q'], ult=[None, None], vol_pre=0.0)
    for l in gzip.open(os.path.join(dir_datos, 'poly_ops.tsv.gz'), 'rt'):
        c = l.rstrip('\n').split('\t')
        if len(c) < 6: continue
        mk = M.get(int(c[1]))
        if not mk or not mk['gi']: continue
        t, o, op, p, a = int(c[0]), int(c[2]), c[3], float(c[4]), float(c[5])
        if not (mk['gi'] - antes_h * 3600 <= t < mk['gi'] - 60): continue
        mk['vol_pre'] += p * a
        if op != 'B' or o not in (0, 1) or not (0.02 <= p <= 0.98): continue
        u = mk['ult'][o]
        if u is None or t >= u[0]: mk['ult'][o] = (t, p)
    for mk in M.values():
        mk['p'] = [u[1] if u else None for u in mk['ult']]
        mk['cuota'] = [(1 / (p + comision(p, mk['fee']))) if p else None for p in mk['p']]
    return M
