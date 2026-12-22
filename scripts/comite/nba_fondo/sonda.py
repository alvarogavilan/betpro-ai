"""Sonda: qué hay y con qué formato (Kalshi NBA, ESPN jugada a jugada con hora real, parte oficial de lesiones de la NBA, cdn.nba.com)."""
import json, sys
from collections import Counter
from red import bajar, kal, kal_pag, log, STATS
s = [x for x in (kal('/series', category='Sports') or {}).get('series') or [] if 'NBA' in x['ticker'] and 'WNBA' not in x['ticker']]
log('series NBA', len(s)); log('corte', kal('/historical/cutoff'))
for x in s:
    a = kal('/markets', series_ticker=x['ticker'], status='settled', limit=1000) or {}
    h = kal('/historical/markets', series_ticker=x['ticker'], limit=1000) or {}
    ma, mh = a.get('markets') or [], h.get('markets') or []
    if ma or mh:
        log(x['ticker'], x.get('title'), '| fee', x.get('fee_type'), x.get('fee_multiplier'), '| rec', len(ma), '+' if a.get('cursor') else '',
            '| hist', len(mh), '+' if h.get('cursor') else '', '|', (ma or mh)[0]['ticker'], (ma or mh)[-1].get('close_time'))
m = (kal('/markets', series_ticker='KXNBAPTS', status='settled', limit=300) or {}).get('markets') or []
if m: log(json.dumps(m[0])[:2500])
for per in (1, 60):
    if m:
        from datetime import datetime
        c = int(datetime.fromisoformat(m[150]['close_time'].replace('Z', '+00:00')).timestamp())
        g = [r['ticker'] for r in m if r['event_ticker'] == m[150]['event_ticker']][:20]
        d = kal('/markets/candlesticks', market_tickers=','.join(g), start_ts=c - 6 * 3600, end_ts=c, period_interval=per, include_latest_before_start='true') or {}
        for z in (d.get('markets') or [])[:2]: log(per, z.get('market_ticker'), len(z.get('candlesticks') or []), json.dumps((z.get('candlesticks') or [])[:2])[:1500])
d = bajar('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261215') or {}
ev = d.get('events') or []; log('ESPN 15-dic-2026', len(ev), [e['id'] for e in ev])
if ev:
    q = bajar('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=' + ev[0]['id']) or {}
    log(list(q)); log(len(q.get('plays') or []), json.dumps((q.get('plays') or [{}])[60])[:900]); log(json.dumps(q.get('injuries'))[:1200])
    log(json.dumps(((q.get('boxscore') or {}).get('players') or [{}])[0])[:1500])
for u in ('https://cdn.nba.com/static/json/liveData/playbyplay/playbyplay_0022600300.json', 'https://cdn.nba.com/static/json/staticData/scheduleLeagueV2.json',
          'https://official.nba.com/nba-injury-report-2026-27-season/',
          'https://ak-static.cms.nba.com/referee/injuryreport/Injury-Report_2025-03-05_05PM.pdf', 'https://ak-static.cms.nba.com/referee/injuryreport/Injury-Report_2025-03-05_01PM.pdf',
          'https://ak-static.cms.nba.com/referee/injuryreport/Injury-Report_2026-02-05_05PM.pdf', 'https://ak-static.cms.nba.com/referee/injuryreport/Injury-Report_2026-02-05_05_00PM.pdf',
          'https://ak-static.cms.nba.com/referee/injuryreport/Injury-Report_2026-12-15_05_00PM.pdf', 'https://ak-static.cms.nba.com/referee/injuryreport/Injury-Report_2026-12-15_05_15PM.pdf',
          'https://ak-static.cms.nba.com/referee/injuryreport/Injury-Report_2026-12-15_05PM.pdf'):
    b = bajar(u, crudo=True, n=2); log(u[-70:], None if b is None else (len(b), b[:60]))
log(dict(STATS))
