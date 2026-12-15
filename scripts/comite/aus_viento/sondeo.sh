#!/bin/bash
# Sondeo de fuentes para AFL/NRL/Super Rugby: cuotas de total (más/menos) y hándicap.
set +e
mkdir -p sondeo; cd sondeo
for f in afl nrl super_rugby superrugby; do
  curl -s -m 60 -o "$f.xlsx" -w "aussportsbetting $f.xlsx %{http_code} %{size_download}\n" "https://www.aussportsbetting.com/historical_data/$f.xlsx"
done
curl -s -m 60 -o asb_page.html -w "aussportsbetting página afl %{http_code}\n" "https://www.aussportsbetting.com/data/historical-afl-results-and-odds-data/"
grep -o 'historical_data/[a-zA-Z_-]*\.xlsx' asb_page.html | sort -u
curl -s -m 60 -o fw.html -w "footywire %{http_code}\n" "https://www.footywire.com/afl/footy/afl_betting?year=2024"
curl -s -m 60 -A 'betpro-research' -o sq.json -w "squiggle %{http_code}\n" "https://api.squiggle.com.au/?q=games;year=2024;round=5"; head -c 600 sq.json; echo
curl -s -m 60 -A 'betpro-research' -o sqs.json -w "squiggle sources %{http_code}\n" "https://api.squiggle.com.au/?q=sources"; head -c 1500 sqs.json; echo
# ESPN core: odds de un partido AFL y NRL recientes
for lg in "australian-football/leagues/afl" "rugby-league/leagues/3" "rugby/leagues/242041"; do
  curl -s -m 60 -o ev.json "https://sports.core.api.espn.com/v2/sports/$lg/events?dates=2025&limit=5"; echo "== $lg"; head -c 400 ev.json; echo
  id=$(python3 -c "import json;j=json.load(open('ev.json'));print(j['items'][0]['\$ref'].split('/events/')[1].split('?')[0])" 2>/dev/null)
  echo "id $id"
  [ -n "$id" ] && curl -s -m 60 "https://sports.core.api.espn.com/v2/sports/$lg/events/$id/competitions/$id/odds" | head -c 1500; echo
done
curl -s -m 60 -o sb.json "https://site.api.espn.com/apis/site/v2/sports/rugby-league/3/scoreboard?dates=20250510"; python3 -c "import json;j=json.load(open('sb.json'));e=j['events'][0];print(e['name'], e['competitions'][0].get('odds'))" 2>&1 | head -c 800; echo
curl -s -m 60 -o sb2.json "https://site.api.espn.com/apis/site/v2/sports/australian-football/afl/scoreboard?dates=20250510"; python3 -c "import json;j=json.load(open('sb2.json'));e=j['events'][0];print(e['name'], e['competitions'][0].get('odds'))" 2>&1 | head -c 800; echo
# Polymarket / Kalshi / Smarkets: ¿mercados de AFL/NRL?
curl -s -m 60 "https://gamma-api.polymarket.com/public-search?q=AFL&limit_per_type=20" | python3 -c "import json,sys;j=json.load(sys.stdin);[print('poly',e.get('title'),e.get('endDate')) for e in j.get('events',[])[:20]]"
curl -s -m 60 "https://gamma-api.polymarket.com/public-search?q=NRL&limit_per_type=20" | python3 -c "import json,sys;j=json.load(sys.stdin);[print('poly',e.get('title'),e.get('endDate')) for e in j.get('events',[])[:20]]"
curl -s -m 60 "https://api.elections.kalshi.com/trade-api/v2/series?limit=1000" | python3 -c "import json,sys;j=json.load(sys.stdin);[print('kalshi',s['ticker'],s['title']) for s in j.get('series',[]) if any(k in (s['title']+s['ticker']).upper() for k in ('AFL','NRL','RUGBY','AUSSIE'))]"
curl -s -m 60 "https://api.smarkets.com/v3/events/?type=australian_rules_match&limit=5" | head -c 800; echo
curl -s -m 60 "https://api.smarkets.com/v3/events/?type_domain=rugby_league&limit=5" | head -c 800; echo
ls -la
