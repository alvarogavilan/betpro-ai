"""Sonda 2: ¿se puede bajar el parte de lesiones por el enlace publicado en official.nba.com? ¿hay archivo abierto en GitHub?"""
import json, os, re, urllib.request
from red import bajar, log
for t in ('2026-27', '2025-26', '2024-25'):
    b = bajar(f'https://official.nba.com/nba-injury-report-{t}-season/', crudo=True, n=2)
    if not b: continue
    s = b.decode('utf8', 'ignore'); L = re.findall(r'https?://[^"\']+njury-[Rr]eport_[^"\']+\.pdf', s); log(t, len(L), L[:3], L[-3:])
    if L:
        p = bajar(L[-1], crudo=True, n=1); log('descarga del enlace oficial:', None if p is None else len(p))
H = {'Authorization': 'Bearer ' + os.environ.get('GH_TOKEN', ''), 'Accept': 'application/vnd.github+json', 'User-Agent': 'x'}
for q in ('nba injury report', 'nba-injury-report', 'nbainjuries', 'nba injuries history dataset', 'nba injury report scraper pdf', 'nba player props odds history', 'nba play by play odds live'):
    try: d = json.load(urllib.request.urlopen(urllib.request.Request('https://api.github.com/search/repositories?per_page=40&sort=updated&q=' + q.replace(' ', '+'), headers=H)))
    except Exception as e: log(q, e); continue
    log('==', q, d['total_count'])
    for r in d['items'][:40]: log('  ', r['full_name'], r['pushed_at'][:10], r['size'], (r.get('license') or {}).get('spdx_id'), str(r['description'])[:110])
