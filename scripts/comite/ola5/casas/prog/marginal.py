import sys,re
s=open('/home/user/ag_datos/ola5/casas/prog/mejor.py').read().split("corre('2324'")[0]
exec(s)
def marg(temp,casas,base,nuevas,lo,hi):
    dias={};n=0;usa=0
    for p in sorted(glob.glob(D+temp+'_*.csv')):
        for r in csv.DictReader(open(p,encoding='latin-1')):
            o={c:[f(r.get(c+x)) for x in 'HDA'] for c in casas}
            if any(None in t for t in o.values()) or any(sum(1/v for v in t)>1.25 for c,t in o.items()): continue
            for i in range(3):
                b=max(o[c][i] for c in base)
                if not lo<=b<hi: continue
                m=max([b]+[o[c][i] for c in nuevas]); dias.setdefault(r['Date'],[]).append(m/b-1); n+=1; usa+=m>b
    x=[v for d in dias.values() for v in d]; md=[st.mean(d) for d in dias.values()]
    print(f"{temp} cuota {lo}-{hi} {'+'.join(NB[c] for c in base)} + {'+'.join(NB[c] for c in nuevas):22s} sube {100*st.mean(x):.2f}% (±{100*st.pstdev(md)/math.sqrt(len(md)):.2f}) mejora en {100*usa/n:.0f}% n={n}")
for lo,hi in ((1,99),(1.6,2.6)):
    A=['B365','BW','IW','WH']
    for k in (['BW'],['IW'],['WH']): marg('2324',A,['B365'],k,lo,hi)
    B=['B365','BF','BW','WH']
    for k in (['BW'],['WH'],['BW','WH']): marg('2425',B,['B365','BF'],k,lo,hi)
    marg('2627',['B365','PP','BW'],['B365','PP'],['BW'],lo,hi)
