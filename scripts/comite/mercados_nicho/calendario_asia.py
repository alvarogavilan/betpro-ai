"""Calendario y resultados oficiales de KBO (koreabaseball.com, GetScheduleList) y NPB (npb.jp schedule_MM_detail.html).
kbo_partidos(año, mes, js) y npb_partidos(año, mes, html) → lista de dict(liga, t (JST), loc, vis, cl, cv, sede, est, nota)."""
import os, re, json, html as H
from datetime import datetime, timedelta, timezone

AQUI = os.path.dirname(os.path.abspath(__file__))
EST = json.load(open(os.path.join(AQUI, 'estadios.json')))
JST = timezone(timedelta(hours=9))
_N = [(e['liga'], n, k) for k, e in EST.items() for n in e['nombres']]


def estadio(liga, txt):
    t = re.sub(r'\s|　', '', txt or '')
    for l, n, k in _N:
        if l == liga and n in t: return k
    return None


def kbo_partidos(y, js):
    out, dia = [], None
    for r in (js or {}).get('rows') or []:
        c = r['row']
        if c[0]['Class'] == 'day':
            dia = c[0]['Text'][:5]; c = c[1:]
        hora = re.sub('<[^>]+>', '', c[0]['Text'])
        play = c[1]['Text']
        eq = re.findall(r'^<span>([^<]+)</span>.*<span>([^<]+)</span>$', play)
        sc = re.findall(r'<span class="(?:win|lose|same)">(\d+)</span>', play)
        if not eq or not dia or not re.match(r'\d+:\d+', hora): continue
        hh, mi = map(int, hora.split(':'))
        t = datetime(y, int(dia[:2]), int(dia[3:5]), hh, mi, tzinfo=JST)
        out.append(dict(liga='kbo', t=t, vis=eq[0][0], loc=eq[0][1], cv=int(sc[0]) if len(sc) == 2 else None, cl=int(sc[1]) if len(sc) == 2 else None,
                        sede=c[-2]['Text'], est=estadio('kbo', c[-2]['Text']), nota=c[-1]['Text']))
    return out


def npb_partidos(y, h):
    out = []
    for md, b in re.findall(r'<tr id="date(\d{4})"[^>]*>(.*?)</tr>', h or '', re.S):
        t1 = re.search(r'class="team1">([^<]+)<', b); t2 = re.search(r'class="team2">([^<]+)<', b)
        if not (t1 and t2): continue
        s1 = re.search(r'class="score1">(\d+)<', b); s2 = re.search(r'class="score2">(\d+)<', b)
        pl = re.search(r'class="place">([^<]*)<', b); tm = re.search(r'class="time">(\d+):(\d+)<', b)
        cm = re.search(r'class="comment">(.*?)</div>', b, re.S)
        if not tm: continue
        t = datetime(y, int(md[:2]), int(md[2:]), int(tm.group(1)), int(tm.group(2)), tzinfo=JST)
        sede = H.unescape(pl.group(1)) if pl else ''
        out.append(dict(liga='npb', t=t, loc=H.unescape(t1.group(1)).strip(), vis=H.unescape(t2.group(1)).strip(), cl=int(s1.group(1)) if s1 else None,
                        cv=int(s2.group(1)) if s2 else None, sede=sede, est=estadio('npb', sede),
                        nota=re.sub(r'<[^>]+>|\s', '', cm.group(1)) if cm else ''))
    return out
