"""Cuotas de TODAS las casas que guarda ESPN en baloncesto universitario (2019-24). Uso: python3 descarga_ncaab_casas.py ncaab_ids.txt salida.jsonl.gz
Si ESPN responde 403 o 429 se para (no se busca otra vía)."""
import sys,json,gzip,time,urllib.request,urllib.error
U='https://sports.core.api.espn.com/v2/sports/basketball/leagues/mens-college-basketball/events/{0}/competitions/{0}/odds?limit=100'
ids=open(sys.argv[1]).read().split(); ok=0
with gzip.open(sys.argv[2],'wt') as f:
    for i in ids:
        try: j=json.load(urllib.request.urlopen(urllib.request.Request(U.format(i),headers={'User-Agent':'research-client/1.0'}),timeout=20))
        except urllib.error.HTTPError as e:
            if e.code in(403,429): print('parado',e.code,i); break
            continue
        except Exception: continue
        g=lambda x,l,k:(x.get(l) or {}).get(k)
        od=[dict(c=(x.get('provider') or {}).get('name'),to=x.get('overUnder'),qo=x.get('overOdds'),qu=x.get('underOdds'),sp=x.get('spread'),sh=g(x,'homeTeamOdds','spreadOdds'),sa=g(x,'awayTeamOdds','spreadOdds'),mh=g(x,'homeTeamOdds','moneyLine'),ma=g(x,'awayTeamOdds','moneyLine'),ap=x.get('open'),ci=x.get('close')) for x in j.get('items',[])]
        f.write(json.dumps({'id':i,'od':od})+'\n'); ok+=1; time.sleep(.25)
print('guardados',ok,'de',len(ids))
