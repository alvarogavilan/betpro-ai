"""Parte oficial de lesiones de la NBA (enlaces publicados en official.nba.com, un PDF cada 15 min desde dic-2025 y cada hora antes):
guarda el TEXTO de cada PDF con su hora de publicación. Uso: SALIDA=dir python3 lesiones.py <desde> <hasta>. Necesita pdftotext."""
import gzip, json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from red import bajar, log, STATS
B = 'https://ak-static.cms.nba.com/referee/injury/Injury-Report_'
d0, d1 = date.fromisoformat(sys.argv[1]), date.fromisoformat(sys.argv[2])
T, N = int(os.environ.get('TROZO', 0)), len(json.loads(os.environ.get('TROZOS', '[0]')))
dias = [d0 + timedelta(i) for i in range((d1 - d0).days + 1)][T::N]


def h12(h): return f'{(h - 1) % 12 + 1:02d}', 'AM' if h < 12 else 'PM'


def pdf(u):
    b = bajar(u, 12, n=3, crudo=True)
    if not b: return None
    p = subprocess.run(['pdftotext', '-layout', '-', '-'], input=b, capture_output=True); return p.stdout.decode('utf8', 'ignore')


def nuevo(d, h, m): a, b = h12(h); return f'{B}{d}_{a}_{m:02d}{b}.pdf'
def viejo(d, h): a, b = h12(h); return f'{B}{d}_{a}{b}.pdf'


tot = 0
with gzip.open(os.path.join(os.environ['SALIDA'], f'lesiones_{T}.jsonl.gz'), 'wt') as f, ThreadPoolExecutor(8) as ex:
    for d in dias:
        if d.month in (7, 8, 9): continue
        s = [(17, 0, nuevo(d, 17, 0))]; modo = 'n' if pdf(s[0][2]) else None
        if not modo: modo = 'v' if pdf(viejo(d, 17)) or pdf(viejo(d, 13)) else None
        if not modo: log(d, 'sin parte'); continue
        if modo == 'n': s = [(h, m, nuevo(d, h, m)) for h in range(8, 23) for m in (0, 15, 30, 45)]
        else: s = [(h, 0 if h != 0 else 0, viejo(d, h)) for h in range(8, 23)]
        k = 0
        for (h, m, u), t in zip(s, ex.map(lambda x: pdf(x[2]), s)):
            if t: f.write(json.dumps(dict(d=str(d), h=h, m=m, modo=modo, t=t)) + '\n'); k += 1
        tot += k; log(d, modo, k, dict(STATS) if d.day == 1 else '')
log('FIN', tot, dict(STATS))
