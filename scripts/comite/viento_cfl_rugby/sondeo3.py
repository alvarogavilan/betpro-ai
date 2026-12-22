"""Sondeo 3 (22/12/2026): ¿guarda ESPN alguna línea de «total de puntos» (número) en ligas de rugby que no se miraron?
Super Rugby, Major League Rugby (EE. UU., donde ESPN usa casas americanas), internacionales, Rugby Championship, Mundial,
Challenge Cup, Currie Cup, NPC y NRL (rugby league). Para cada liga y temporada toma hasta 8 partidos, pide las cuotas
del API core y el pickcenter del summary, y apunta proveedor, overUnder y claves con «total».

Uso: python3 -I sondeo3.py <dir_salida>
"""
import sys, os, json, time, urllib.request, collections

OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'research-client'}
def get(u, t=60):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t); return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, None
    except Exception as e:
        return str(e)[:80], None
def p(*a): print(*a, flush=True)

LIGAS = [('rugby', '242041', 'super_rugby'), ('rugby', '289262', 'mlr'), ('rugby', '289234', 'test_internacional'),
         ('rugby', '244293', 'rugby_championship'), ('rugby', '164205', 'mundial'), ('rugby', '272073', 'challenge_cup'),
         ('rugby', '270555', 'currie_cup'), ('rugby', '270563', 'npc'), ('rugby', '271937', 'champions_cup'),
         ('rugby', '268565', 'lions'), ('rugby-league', '3', 'nrl')]
resumen = {}
ejemplos = {}
for dep, lg, nom in LIGAS:
    B = f'https://sports.core.api.espn.com/v2/sports/{dep}/leagues/{lg}'
    for y in range(2014, 2027):
        s, j = get(f'{B}/events?dates={y}&limit=500')
        items = (j or {}).get('items', []) if isinstance(j, dict) else []
        ids = [it['$ref'].split('/events/')[1].split('?')[0] for it in items]
        if not ids:
            p(f'{nom} {y}: {s} sin eventos'); continue
        muestra = ids[:: max(1, len(ids) // 8)][:8]
        cnt = collections.Counter()
        for eid in muestra:
            s2, o = get(f'{B}/events/{eid}/competitions/{eid}/odds')
            its = (o or {}).get('items', []) if isinstance(o, dict) else []
            if its: cnt['con_cuotas'] += 1
            for it in its:
                prov = (it.get('provider') or {}).get('name')
                cnt['prov:' + str(prov)] += 1
                if it.get('overUnder') not in (None, 0, '0'):
                    cnt['overUnder_numero'] += 1
                    ejemplos.setdefault(nom, []).append({'ev': eid, 'prov': prov, 'ou': it.get('overUnder'),
                                                         'over': it.get('overOdds'), 'under': it.get('underOdds')})
                to = ((it.get('bettingOdds') or {}).get('teamOdds') or {})
                for k, v in to.items():
                    if 'otal' in k:
                        cnt['clave_total'] += 1
                        if any(x in json.dumps(v) for x in ('"handicap"', '"line"', '"points"', '"total"')):
                            cnt['clave_total_con_numero'] += 1
                            ejemplos.setdefault(nom + '_tO', []).append({'ev': eid, k: v})
            # pickcenter del summary (API site)
            s3, sm = get(f'https://site.api.espn.com/apis/site/v2/sports/{dep}/{lg}/summary?event={eid}')
            pc = (sm or {}).get('pickcenter') or [] if isinstance(sm, dict) else []
            for x in pc:
                if x.get('overUnder') not in (None, 0):
                    cnt['pickcenter_ou'] += 1
                    ejemplos.setdefault(nom + '_pc', []).append({'ev': eid, 'prov': (x.get('provider') or {}).get('name'), 'ou': x.get('overUnder')})
            time.sleep(0.15)
        resumen[f'{nom} {y}'] = dict(cnt, eventos=len(ids), muestra=len(muestra))
        p(f'{nom} {y}: eventos {len(ids)} muestra {len(muestra)} ->', dict(cnt))
json.dump({'resumen': resumen, 'ejemplos': ejemplos}, open(f'{OUT}/sondeo3.json', 'w'), indent=1)
p('EJEMPLOS', json.dumps({k: v[:3] for k, v in ejemplos.items()})[:3000])
