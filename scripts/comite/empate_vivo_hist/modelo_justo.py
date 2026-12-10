"""Modelo JUSTO del empate a 90' en directo, sin precios de Polymarket.
P(empate al final | minuto M, estado del marcador, prob. de empate previa de las casas, quién va delante).
Datos: base_justa.jsonl.gz (ESPN + football-data). Ajuste: regresión logística por (minuto ±2, clase de estado) con
x1 = logit(pD previa) y, si un equipo gana por 1, x2 = pGana(el que pierde) − pGana(el que gana) previas.
Ajusta con partidos hasta 30/06/2025 y comprueba la calibración fuera de muestra (01/07/2025 en adelante); después reajusta con todo.
Uso: python3 -I modelo_justo.py <base_justa.jsonl.gz> <modelo_justo.json>"""
import sys, json, gzip, math
from collections import defaultdict
import numpy as np
from sklearn.linear_model import LogisticRegression
CORTE = '2025-07-01'
lg = lambda p: math.log(p / (1 - p))


def estado(goles, M):
    """Goles (local, visitante) con minuto mostrado ≤ M (45+2 cuenta como 45,02: solo entra desde M=46)."""
    h = sum(1 for m, s in goles if m <= M and s == 'l'); a = sum(1 for m, s in goles if m <= M and s == 'v')
    return h, a


def clase(h, a):
    d = h - a
    if d == 0: return '0-0' if h == 0 else ('1-1' if h == 1 else '2-2+')
    if abs(d) == 1: return '±1'
    return '±2+'


def rasgos(c, h, a, pre):
    pH, pD, pA = pre[:3]
    x1 = lg(min(max(pD, 0.05), 0.6))
    if c == '±1':
        pg, pp = (pH, pA) if h > a else (pA, pH)   # gana / pierde
        return [x1, pp - pg]
    return [x1]


def filas(partidos, M, c_obj, ancho=2):
    X, y = [], []
    for p in partidos:
        if not p.get('pre'): continue
        emp = int(p['gl'] == p['gv'])
        for m in range(M - ancho, M + ancho + 1):
            h, a = estado(p['goles'], m)
            if clase(h, a) != c_obj: continue
            X.append(rasgos(c_obj, h, a, p['pre'])); y.append(emp)
    return np.array(X), np.array(y)


CLASES = ['0-0', '1-1', '2-2+', '±1', '±2+']
MINS = list(range(5, 90, 5)) + [46]


def ajustar(partidos):
    mod = {}
    for M in sorted(set(MINS)):
        for c in CLASES:
            X, y = filas(partidos, M, c)
            if len(y) < 150 or y.min() == y.max(): continue
            r = LogisticRegression(C=10.0).fit(X, y)
            mod[f'{M}|{c}'] = dict(b0=float(r.intercept_[0]), b=[float(v) for v in r.coef_[0]], n=int(len(y)), tasa=float(y.mean()))
    return mod


def predecir(mod, M, h, a, pre):
    c = clase(h, a)
    Ms = sorted({int(k.split('|')[0]) for k in mod if k.endswith('|' + c)}, key=lambda x: abs(x - M))
    if not Ms: return None
    # interpolación lineal entre los dos minutos ajustados más cercanos
    m1 = Ms[0]; m2 = next((x for x in Ms[1:] if (x - M) * (m1 - M) < 0), None)
    def una(mm):
        k = mod[f'{mm}|{c}']; z = k['b0'] + sum(b * x for b, x in zip(k['b'], rasgos(c, h, a, pre))); return 1 / (1 + math.exp(-z))
    if m2 is None or m1 == M: return una(m1)
    w = abs(m2 - M) / abs(m2 - m1); return w * una(m1) + (1 - w) * una(m2)


if __name__ == '__main__':
    BASE, OUT = sys.argv[1:3]
    P = [json.loads(l) for l in gzip.open(BASE, 'rt')]
    entreno = [p for p in P if p['fecha'] < CORTE]; prueba = [p for p in P if p['fecha'] >= CORTE]
    print('partidos', len(P), '· con cuotas', sum(1 for p in P if p.get('pre')), '· ajuste', len(entreno), '· prueba', len(prueba))
    # 1) tabla empírica (todas las ligas, con y sin cuotas)
    print('\n=== P(empate final) EMPÍRICA por minuto y marcador (todas las ligas ESPN 2023-26) ===')
    for M in (30, 46, 60, 75):
        cnt = defaultdict(lambda: [0, 0])
        for p in P:
            h, a = estado(p['goles'], M); c = clase(h, a); cnt[c][0] += 1; cnt[c][1] += p['gl'] == p['gv']
        print(f'  min {M if M != 46 else "45+ (descanso)"}: ' + ' · '.join(f'{c} {cnt[c][1]/cnt[c][0]:.3f} (n {cnt[c][0]})' for c in CLASES if cnt[c][0]))
    # por tercil de pD previa
    print('\n=== Por prob. de empate previa (cierre de las casas) ===')
    for M in (30, 46, 60, 75):
        for c in ('0-0', '1-1', '±1'):
            cnt = defaultdict(lambda: [0, 0])
            for p in P:
                if not p.get('pre'): continue
                h, a = estado(p['goles'], M)
                if clase(h, a) != c: continue
                pD = p['pre'][1]; b = '<0.25' if pD < 0.25 else '0.25-0.28' if pD < 0.28 else '0.28-0.31' if pD < 0.31 else '≥0.31'
                cnt[b][0] += 1; cnt[b][1] += p['gl'] == p['gv']
            print(f'  min {M:2d} {c:4s}: ' + ' · '.join(f'pD {b} {cnt[b][1]/cnt[b][0]:.3f} (n {cnt[b][0]})' for b in ('<0.25', '0.25-0.28', '0.28-0.31', '≥0.31') if cnt[b][0]))
    # ±1: va ganando el favorito o el no favorito
    print('\n=== ±1: según quién gana ===')
    for M in (30, 46, 60, 75):
        cnt = defaultdict(lambda: [0, 0])
        for p in P:
            if not p.get('pre'): continue
            h, a = estado(p['goles'], M)
            if clase(h, a) != '±1': continue
            pH, pD, pA = p['pre'][:3]; fav_gana = (pH > pA) == (h > a)
            cnt['favorito gana' if fav_gana else 'no favorito gana'][0] += 1; cnt['favorito gana' if fav_gana else 'no favorito gana'][1] += p['gl'] == p['gv']
        print(f'  min {M:2d}: ' + ' · '.join(f'{k} {v[1]/v[0]:.3f} (n {v[0]})' for k, v in cnt.items()))
    # 2) calibración fuera de muestra
    mod = ajustar(entreno)
    print('\n=== Calibración fuera de muestra (ajuste < 07/2025, prueba ≥ 07/2025) ===')
    for M in (30, 46, 60, 75):
        for c in ('0-0', '1-1', '±1'):
            pr, ys = [], []
            for p in prueba:
                if not p.get('pre'): continue
                h, a = estado(p['goles'], M)
                if clase(h, a) != c: continue
                q = predecir(mod, M, h, a, p['pre'])
                if q is not None: pr.append(q); ys.append(p['gl'] == p['gv'])
            if pr:
                pr, ys = np.array(pr), np.array(ys, float)
                brier = float(np.mean((pr - ys) ** 2)); bri0 = float(np.mean((ys.mean() - ys) ** 2))
                print(f'  min {M:2d} {c:4s} n {len(ys):5d} predicho {pr.mean():.3f} real {ys.mean():.3f} · Brier {brier:.4f} (tasa fija {bri0:.4f})')
    # 3) modelo final con todo
    mod = ajustar(P)
    json.dump(dict(nota='P(empate 90) = sigmoide(b0 + b·x); x1 = logit(pD previa), x2 (solo ±1) = pGana(pierde) − pGana(gana)', modelo=mod),
              open(OUT, 'w'), indent=0)
    print('\nmodelo guardado', OUT, len(mod), 'celdas')
    print('\n=== Cuota JUSTA del empate (1/P) con pD previa 0,27 (típica) ===')
    for M in (30, 46, 55, 60, 65, 70, 75, 80):
        fila = []
        for c, (h, a), pre in (('0-0', (0, 0), (0.37, 0.27, 0.36)), ('1-1', (1, 1), (0.37, 0.27, 0.36)),
                               ('±1 igualados', (1, 0), (0.365, 0.27, 0.365)), ('±1 gana fav', (1, 0), (0.55, 0.25, 0.20)), ('±1 gana nofav', (0, 1), (0.55, 0.25, 0.20))):
            q = predecir(mod, M, h, a, pre); fila.append(f'{c} {q:.3f} ({1/q:.2f})')
        print(f'  min {M:2d}: ' + ' · '.join(fila))
    print('\n=== CUOTA MÍNIMA (= 1/P justa) del empate en directo por minuto, marcador y cuota previa del empate ===')
    print('  cuota previa del empate 3,0 / 3,5 / 4,2 (pD ≈ 0,32 / 0,27 / 0,22, sin margen); ±1: «nofav» = va ganando el no favorito')
    for M in (30, 46, 55, 60, 65, 70, 75, 80):
        fila = []
        for c, (h, a) in (('0-0', (0, 0)), ('1-1', (1, 1)), ('±1 nofav', (0, 1)), ('±1 fav', (1, 0))):
            cu = []
            for pD in (0.32, 0.27, 0.22):
                pre = (0.5 * (1 - pD) + (0.12 if c.startswith('±1') else 0), pD, 0.5 * (1 - pD) - (0.12 if c.startswith('±1') else 0))
                cu.append(f'{1 / predecir(mod, M, h, a, pre):.2f}')
            fila.append(f'{c} ' + '/'.join(cu))
        print(f'  min {M if M != 46 else "HT"}: ' + ' · '.join(fila))
