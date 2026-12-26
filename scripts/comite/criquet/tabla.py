"""cricsheet → tabla por partido (dos primeras entradas) para el estudio de críquet.  python3 -I tabla.py <all.zip> <salida.pkl>"""
import sys, json, zipfile, pandas as pd
z = zipfile.ZipFile(sys.argv[1]); F = []
for n in z.namelist():
    if not n.endswith('.json'): continue
    d = json.loads(z.read(n)); i = d['info']; inn = [x for x in d.get('innings', []) if not x.get('super_over')]
    o = i.get('outcome', {}); t = i.get('toss', {}); of = i.get('officials', {})
    r = dict(id=n[:-5], fecha=i['dates'][0], tipo=i.get('match_type'), g=i.get('gender'), ev=(i.get('event') or {}).get('name', ''), sede=i.get('venue', ''), ciudad=i.get('city', ''), overs=i.get('overs'),
             eqs=i.get('teams'), sorteo=t.get('winner'), dec=t.get('decision'), gan=o.get('winner'), res=o.get('result', ''), met=o.get('method', ''), elim=o.get('eliminator', ''), ump=of.get('umpires', []))
    reg = i.get('registry', {}).get('people', {}); r['once'] = {k: [reg.get(p, p) for p in v] for k, v in (i.get('players') or {}).items()}
    for k, x in enumerate(inn[:2], 1):
        run = w = b = s6 = s4 = 0; cum = {}; bat = {}; bol = {}; lan = []; ent = []
        for ov in x.get('overs', []):
            for q in ov['deliveries']:
                e = q.get('extras', {}); leg = 'wides' not in e and 'noballs' not in e; rb = q['runs']['batter']; tot = q['runs']['total']
                run += tot; b += leg; nw = sum(1 for y in q.get('wickets', []) if y.get('kind') not in ('retired hurt', 'retired not out')); w += nw
                s6 += rb == 6 and not q['runs'].get('non_boundary'); s4 += rb == 4 and not q['runs'].get('non_boundary')
                u = bat.setdefault(reg.get(q['batter'], q['batter']), [0, 0]); u[0] += rb; u[1] += 'wides' not in e
                v = bol.setdefault(reg.get(q['bowler'], q['bowler']), [0, 0, 0]); v[0] += tot - e.get('byes', 0) - e.get('legbyes', 0); v[1] += leg; v[2] += nw
            cum[ov['over'] + 1] = (run, w); lan.append(sorted({(reg.get(q['bowler'], q['bowler'])) for q in ov['deliveries']}, key=lambda p: -sum(reg.get(q['bowler'], q['bowler']) == p for q in ov['deliveries']))[0]); ent.append([reg.get(q[k], q[k]) for q in ov['deliveries'][-1:] for k in ('batter', 'non_striker')])
        r |= {f'eq{k}': x.get('team'), f'r{k}': run, f'w{k}': w, f'b{k}': b, f's6_{k}': s6, f's4_{k}': s4, f'cum{k}': cum, f'bat{k}': bat, f'bol{k}': bol, f'lan{k}': lan, f'ent{k}': ent, f'pp{k}': [(y.get('from'), y.get('to'), y.get('type')) for y in x.get('powerplays', [])], f'obj{k}': (x.get('target') or {}).get('runs'), f'ovo{k}': (x.get('target') or {}).get('overs'), f'orden{k}': list(bat)}
    F.append(r)
D = pd.DataFrame(F).sort_values(['fecha', 'id']).reset_index(drop=True); D.to_pickle(sys.argv[2]); print(len(D), D.tipo.value_counts().to_dict())
