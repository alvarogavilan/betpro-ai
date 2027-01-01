"""Descarga de Polymarket (API pública Gamma, sin clave) lo que falta en el archivo. Dos modos:
  foto      → todas las preguntas deportivas que NO son de un partido y siguen ABIERTAS, con mejor compra y venta. Lanzada cada hora permite el examen del futuro que salta (D4) sin la trampa de «solo resueltos».
  catalogo  → preguntas NO deportivas (abiertas y cerradas) cuyo texto habla de cosas que pueden tocar al deporte.
Uso: descarga_abiertos.py MODO SALIDA.jsonl.gz [minutos]. Cliente genérico, sin datos de nadie. Si la web responde 401, 403 o 429, PARA y sale con error: no se insiste ni se busca otra vía."""
import sys,os,json,gzip,time,re,urllib.request,urllib.parse,urllib.error
API=os.environ.get('POLY_API','https://gamma-api.polymarket.com'); modo,sal=sys.argv[1:3]; lim=time.time()+60*float(sys.argv[3] if len(sys.argv)>3 else 30)
CLAVE=re.compile(r'\b(coach|manager|sacked|fired|transfer|trade[ds]?|injur\w*|retire\w*|suspen\w*|ban(?:ned)?|strike|lockout|boycott|visa|travel ban|heat|hurricane|storm|snow|temperature|air quality|stadium|olympics?|world cup|super bowl|nba|nfl|mlb|nhl|fifa|uefa|ufc)\b',re.I)
def get(u):
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'python-urllib','Accept':'application/json','Accept-Encoding':'gzip'}),timeout=60) as r:
                b=r.read(); return json.loads(gzip.decompress(b) if b[:2]==b'\x1f\x8b' else b)
        except urllib.error.HTTPError as e:
            if e.code in(401,403,429): sys.exit(f'la web responde {e.code}: se deja')
            if i==3 or e.code<500: sys.exit(f'error {e.code} en {u}')
        except (urllib.error.URLError,TimeoutError,ConnectionError) as e:
            if i==3: sys.exit(f'sin respuesta: {e!r}')
        time.sleep(2*2**i)
def eventos(extra):
    cur=None
    while True:
        if time.time()>lim: print('AVISO: se acabó el tiempo, lista INCOMPLETA',flush=True); global corto; corto=True; return
        d=get(f'{API}/events/keyset?limit=100&{extra}'+('&after_cursor='+urllib.parse.quote(str(cur)) if cur else '')); ev=d if isinstance(d,list) else d.get('events') or d.get('data') or []
        yield from ev
        cur=None if isinstance(d,list) else d.get('next_cursor')
        if not ev or not cur: return
        time.sleep(.2)
corto=False; L=lambda x: json.loads(x) if isinstance(x,str) else x; ahora=int(time.time()); n=k=0; vistos=set(); dep=get(f'{API}/tags/slug/sports')['id']
with gzip.open(sal,'wt') as f:
    for extra in ([f'tag_id={dep}&closed=false'] if modo=='foto' else ['closed=false','closed=true']):
        for e in eventos(extra):
            n+=1; tags=[t.get('slug') for t in e.get('tags') or [] if isinstance(t,dict)]
            if e.get('id') in vistos: continue
            vistos.add(e.get('id')); ms=e.get('markets') or []
            if modo=='foto':
                if 'games' in tags or any(m.get('gameStartTime') for m in ms) or re.search(r'\bvs\.?\b',str(e.get('title')),re.I): continue
            elif 'sports' in tags or not CLAVE.search(' '.join([str(e.get('title'))]+[str(m.get('question')) for m in ms])): continue
            k+=1; f.write(json.dumps(dict(hora=ahora,id=e.get('id'),titulo=e.get('title'),tags=tags,excluyente=e.get('negRisk'),fin=e.get('endDate'),mercados=[dict(id=m.get('id'),cond=m.get('conditionId'),q=m.get('question'),
                creado=m.get('createdAt'),cierra=m.get('closedTime'),cerrado=m.get('closed'),compra=m.get('bestBid'),venta=m.get('bestAsk'),ultimo=m.get('lastTradePrice'),precios=L(m.get('outcomePrices')),tokens=L(m.get('clobTokenIds')),volumen=m.get('volumeNum')) for m in ms]),ensure_ascii=False)+'\n')
print(modo,'· eventos leídos',n,'· guardados',k,'· completo',not corto)
