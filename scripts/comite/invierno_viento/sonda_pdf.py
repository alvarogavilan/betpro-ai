"""Sonda: PDFs públicos de resultados de la IBU (ibu.blob.core.windows.net, los que enlazan la web oficial y Wikipedia)."""
import os, subprocess
from comun import crudo

BL = 'https://ibu.blob.core.windows.net/docs/'


def texto(b):
    p = '/tmp/x.pdf'; open(p, 'wb').write(b)
    return subprocess.run(['pdftotext', '-layout', p, '-'], capture_output=True, text=True).stdout


def main(DIR, extra):
    pruebas = [('2425', 'SWRL', 'CP02', 'SMSP', 'C73B'), ('2425', 'SWRL', 'CP01', 'SMIN', 'C73A'), ('2425', 'SWRL', 'CP01', 'SMIN', 'C73B'),
               ('2425', 'SWRL', 'CP02', 'SMSP', 'C51A'), ('2425', 'SWRL', 'CP02', 'SMSP', 'C51B'), ('1314', 'SWRL', 'CP01', 'SMSP', 'C73B'),
               ('1112', 'SWRL', 'CP01', 'SMSP', 'C73B'), ('2425', 'SIBU', 'CP01', 'SMSP', 'C73B'), ('2425', 'SWRL', 'CH01', 'SMSP', 'C73B'),
               ('2627', 'SWRL', 'CP01', 'SMSP', 'C73B'), ('2627', 'SWRL', 'CP02', 'SMSP', 'C51A'), ('2627', 'SWRL', 'CP03', 'SMSP', 'C51A'),
               ('2425', 'SWRL', 'CP02', 'SMSP', 'C82'), ('2425', 'SWRL', 'CP02', 'SMSP', 'C77A')]
    os.makedirs(os.path.join(DIR, 'sonda'), exist_ok=True)
    for s, lv, ev, ra, doc in pruebas:
        u = f'{BL}{s}/BT/{lv}/{ev}/{ra}/{doc}_v1.pdf'
        st, b = crudo(u, n=2)
        print('==', st, len(b), u)
        if st == 200 and b[:4] == b'%PDF':
            t = texto(b); open(os.path.join(DIR, 'sonda', f'{s}_{lv}_{ev}_{ra}_{doc}.txt'), 'w').write(t)
            print(t[:3500])
