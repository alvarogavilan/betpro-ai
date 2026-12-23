import sys,json,re,collections,pickle,subprocess,gzip,io
R='alvarogavilan/betpro-ai'
KX=re.compile(r'T20|ODI|TESTMATCH|CRICK|IPL|RUGBY|NRL|AFL(?!$)|URC|TOP14|PREMRUG|VOLL|HANDB|NLL|PLL|LAX|LACROS|SOFTB|PICKLE|BADMIN|SQUASH|PADEL|CURL|CHESS|SUMO|BOWL|NETBALL|UFL|CFL|KBO|NPB|LPBC|BBL|SUPERRUG|DARTS(?=X)',re.I)
PX=re.compile(r'cric|t20|big-bash|bbl|wbbl|hb[a-z0-9]+-games|vb[a-z0-9]+-games|rugby|^ru[a-z0-9]+-games|nrl|afl|mlp|ppa|pickle|pll|nll|chess|super-league-games|bash|ipl|legends-league|sheffield|ranji|odc|wncl|curl|sumo|lacros|softball',re.I)
cat={};serK=collections.defaultdict(set);serP=collections.defaultdict(set);ti={};res={};fot=collections.defaultdict(list)
for l in open('libro.txt'):
    i,_,n=l.split()
    p=subprocess.Popen(f'gh api -H "Accept: application/octet-stream" repos/{R}/releases/assets/{i} | zcat',shell=True,stdout=subprocess.PIPE,text=True,bufsize=1<<20)
    t=0
    for s in p.stdout:
        if s.startswith('["K"') or s.startswith('["P"'):
            a=s.split('"',4)
            if len(a)>3 and a[3] in cat:
                x=json.loads(s); fot[x[1]].append((t,)+tuple(x[2:]))
        elif s.startswith('["R"'):
            x=json.loads(s)
            if str(x[2]) in cat: res[str(x[2])]=x[3]
        elif s.startswith('{"tipo":"m"'):
            x=json.loads(s); k=x['f']=='kalshi'; se=x['serie'] if k else str(x.get('dep'))
            (serK if k else serP)[se].add(x['ev']); ti.setdefault(('K' if k else 'P')+se,x['titulo'])
            if (KX if k else PX).search(se) and str(x['id']) not in cat: cat[str(x['id'])]={z:x.get(z) for z in('f','ev','serie','dep','titulo','q','mt','linea','lados','lado','strike','inicio','sub')}
        elif s.startswith('{"tipo":"barrido"'):
            t=json.loads(s)['t']
    print(n,len(cat),len(fot),len(res),flush=True)
    pickle.dump((cat,dict(serK),dict(serP),ti,res,dict(fot)),open('libro.pkl','wb'))
