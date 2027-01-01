import csv,glob,itertools,math,os,statistics as st
D='/home/user/ag_datos/ola5/casas/datos/'
def f(x):
    try:
        v=float(x); return v if v>1 else None
    except: return None
def justa(t):
    s=sum(1/x for x in t); return [1/x/s for x in t]
NB={'B365':'Bet365','BF':'Betfair','PP':'Betfair(PP)','BW':'Bwin','WH':'WillHill','IW':'Interwetten','BFE':'Intercambio'}
def corre(temp,casas,base):
    R=[]
    for p in sorted(glob.glob(D+temp+'_*.csv')):
        for r in csv.DictReader(open(p,encoding='latin-1')):
            o={}
            for c in casas:
                t=[f(r.get(c+x)) for x in 'HDA']
                if None in t or not 1.0<sum(1/v for v in t)<1.25 and c!='BFE': break
                if c=='BFE': t=[1+(v-1)*.98 for v in t]
                o[c]=t
            if len(o)<len(casas): continue
            ps=[f(r.get('PSC'+x)) for x in 'HDA']; fu='PSC'
            if None in ps: ps=[f(r.get('AvgC'+x)) for x in 'HDA']; fu='AvgC'
            if None in ps: continue
            pre=[f(r.get('PS'+x)) for x in 'HDA']
            R.append((o,justa(ps),justa(pre) if None not in pre else None,'HDA'.find(r.get('FTR') or 'x'),fu,r['Date']))
    n=len(R); print(f"\n== {temp} partidos={n} cierre Pinnacle en {sum(x[4]=='PSC' for x in R)}")
    for c in casas: print(f"  {NB[c]:12s} margen medio {100*(st.mean(sum(1/v for v in x[0][c]) for x in R)-1):.2f}%")
    for k in range(1,len(casas)+1):
        for co in itertools.combinations(casas,k):
            g=[];real=[];sup=0;gan=[]; subida=[]
            for o,q,pre,res,_,_ in R:
                for i in range(3):
                    b=max(o[c][i] for c in co); ref=max(o[c][i] for c in base if c in o)
                    g.append(b*q[i]-1); real.append((b if res==i else 0)-1); subida.append(b/o['B365'][i]-1)
                    if pre and b*pre[i]>=1.02: gan.append((b if res==i else 0)-1)
            e=f"vent>=2%: n={len(gan)} ROI {100*st.mean(gan):+.1f}%±{100*st.pstdev(gan)/math.sqrt(len(gan)):.1f}" if len(gan)>20 else ''
            marca='*' if all(b in co for b in base) else ' '
            print(f"{marca}{k} {'+'.join(NB[c] for c in co):52s} teorico {100*st.mean(g):+.2f}% real {100*st.mean(real):+.2f}% cuota vs solo B365 {100*st.mean(subida):+.2f}%  {e}")
corre('2324',['B365','BW','IW','WH'],['B365'])
corre('2425',['B365','BF','BW','WH','BFE'],['B365','BF'])
corre('2627',['B365','PP','BW'],['B365','PP'])
