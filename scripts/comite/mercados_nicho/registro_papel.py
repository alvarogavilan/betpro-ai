"""Registro EN PAPEL (sin dinero, sin avisos) de KBO y NPB, temporada 2027: tiempo PREVISTO en estadios al aire libre.
Reglas fijadas el 17/12/2026 a partir del efecto físico medido 2015-2026 (salida_beisbol_asia.txt); NO aprobadas contra una línea
porque no hay totales gratis de KBO/NPB:
  MÁS   si estadio abierto y temperatura prevista media (3 h desde el inicio) ≥ 30 °C
  MÁS   si viento previsto ≥ 6 m/s en Koshien, Jingu, Sajik o ZOZO Marine
  MENOS si estadio abierto y temperatura prevista < 12 °C
Mercado Bet365 equivalente: «Total de carreras» (más/menos). La línea se cruzará después con el registro de Smarkets
(registro_mercados) y, si se apunta a mano, con la de Bet365.
Modo foto: partidos de hoy y mañana (hora de Corea/Japón) → previsión Open-Meteo y señal. Modo liquidar: añade el marcador
oficial a las fotos pasadas. Salida: <dir>/registro/AAAA-MM-DD.jsonl. Uso: python3 -I registro_papel.py foto|liquidar <dir>
"""
import sys, os, json, glob, time, urllib.request, urllib.parse
from datetime import datetime, timedelta, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from calendario_asia import EST, JST, kbo_partidos, npb_partidos

MODO, OUT = sys.argv[1], sys.argv[2]
REG = os.path.join(OUT, 'registro'); os.makedirs(REG, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0 (betpro-registro)'}
VENTOSOS = {'npb_koshien', 'npb_jingu', 'kbo_sajik', 'npb_chiba'}


def get(url, data=None, cab=None, crudo=False):
    h = dict(UA); h.update(cab or {})
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=h), timeout=60) as r:
                b = r.read()
                return b if crudo else json.loads(b)
        except Exception as e:
            print('fallo', url[:100], e, flush=True); time.sleep(5 * (i + 1))
    return None


def calendario(y, m):
    d = urllib.parse.urlencode(dict(leId='1', srIdList='0,9,6', seasonId=str(y), gameMonth=f'{m:02d}', teamId='')).encode()
    js = get('https://www.koreabaseball.com/ws/Schedule.asmx/GetScheduleList', data=d,
             cab={'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest',
                  'Referer': 'https://www.koreabaseball.com/Schedule/Schedule.aspx'})
    b = get(f'https://npb.jp/games/{y}/schedule_{m:02d}_detail.html', crudo=True)
    return kbo_partidos(y, js) + npb_partidos(y, b.decode('utf-8', 'replace') if b else '')


def clave(p): return f"{p['liga']}|{p['t'].isoformat()}|{p['loc']}|{p['vis']}"


ahora = datetime.now(JST)
if MODO == 'foto':
    if ahora.month < 3 or ahora.month > 11: print('fuera de temporada'); sys.exit(0)
    ps = [p for p in calendario(ahora.year, ahora.month) if ahora <= p['t'] <= ahora + timedelta(hours=36) and p['est']]
    ruta = os.path.join(REG, ahora.strftime('%Y-%m-%d') + '.jsonl')
    hechas = set()
    if os.path.exists(ruta): hechas = {json.loads(l)['clave'] for l in open(ruta)}
    n = 0
    with open(ruta, 'a') as f:
        for p in ps:
            if clave(p) in hechas: continue
            e = EST[p['est']]
            js = get(f'https://api.open-meteo.com/v1/forecast?latitude={e["lat"]}&longitude={e["lon"]}&hourly=temperature_2m,wind_speed_10m,'
                     f'wind_direction_10m,precipitation&timezone=UTC&wind_speed_unit=ms&forecast_days=3')
            h = (js or {}).get('hourly') or {}
            u = p['t'].astimezone(timezone.utc).replace(minute=0)
            ii = [h.get('time', []).index(x) for x in [(u + timedelta(hours=k)).strftime('%Y-%m-%dT%H:%M') for k in range(3)] if x in h.get('time', [])]
            if len(ii) < 3: continue
            temp = sum(h['temperature_2m'][i] for i in ii) / 3; vien = sum(h['wind_speed_10m'][i] for i in ii) / 3
            lluv = sum(h['precipitation'][i] or 0 for i in ii)
            senal = []
            if e['techo'] == 'abierto' and temp >= 30: senal.append('MÁS calor')
            if p['est'] in VENTOSOS and vien >= 6: senal.append('MÁS viento')
            if e['techo'] == 'abierto' and temp < 12: senal.append('MENOS frío')
            f.write(json.dumps(dict(clave=clave(p), foto=ahora.isoformat(), liga=p['liga'], inicio=p['t'].isoformat(), local=p['loc'], visitante=p['vis'],
                                    estadio=p['est'], techo=e['techo'], temp=round(temp, 1), viento=round(vien, 1), lluvia=round(lluv, 1),
                                    senal=senal, mercado_bet365='Total de carreras (más/menos)'), ensure_ascii=False) + '\n')
            n += 1
    print('fotos nuevas', n, 'de', len(ps))
else:
    cal = {}
    for ruta in sorted(glob.glob(os.path.join(REG, '*.jsonl'))):
        filas = [json.loads(l) for l in open(ruta)]
        if all('carreras' in r or 'nota' in r for r in filas): continue
        cambio = False
        for r in filas:
            if 'carreras' in r or 'nota' in r: continue
            t = datetime.fromisoformat(r['inicio'])
            if t > ahora - timedelta(hours=6): continue
            k = (t.year, t.month)
            if k not in cal: cal[k] = {clave(p): p for p in calendario(*k)}
            p = cal[k].get(r['clave'])
            if p and p['cl'] is not None: r['carreras'] = p['cl'] + p['cv']; r['marcador'] = f"{p['cl']}-{p['cv']}"; cambio = True
            elif p and p['nota'] not in ('', '-') and t < ahora - timedelta(days=1): r['nota'] = p['nota']; cambio = True
        if cambio:
            with open(ruta, 'w') as f:
                for r in filas: f.write(json.dumps(r, ensure_ascii=False) + '\n')
    print('liquidación hecha')
