import gzip,json,glob,pickle,numpy as np,pandas as pd
T=('T','TP','TF','TB','P','G','PEN'); R=[]; vis=set()
for f in sorted(glob.glob('dat/vivo__*')):
    for l in gzip.open(f,'rt'):
        if not l.strip(): continue
        r=json.loads(l)
        if r['id'] in vis: continue
        vis.add(r['id']); ev=[e for e in r['ev'] if (e[3] if len(e)>3 else 1)==1]
        if len(r['ev'])<15 or sum(e[1] in T for e in r['ev'])<6: continue
        if sum(e[1] in('G','GA') for e in r['ev'])!=(r.get('gl')or 0)+(r.get('gv')or 0) and sum(e[1]=='G' for e in r['ev'])!=(r.get('gl')or 0)+(r.get('gv')or 0): continue
        gg=('G',) if sum(e[1]=='G' for e in r['ev'])==(r.get('gl')or 0)+(r.get('gv')or 0) else ('G','GA')
        cu=r.get('cu') or {}; GT=[e[0] for e in ev if e[1] in gg]
        for m in (15,20,25,30,35):
            a=[e for e in ev if e[0]<=m]; s=[e for e in a if e[1] in T]; g=sum(x<=m for x in GT)
            gl=sum(1 for e in a if e[1] in gg and e[2]=='l'); pu=lambda q:sum(e[1] in('TP','G','PEN') for e in q)
            R.append((r['id'],r['liga'],r['fecha'][:10],m,g,abs(2*gl-g),len(s),pu(s),sum(len(e)>4 and e[4]==1 for e in s),sum(e[0]>m-10 for e in s),pu([e for e in s if e[0]>m-10]),sum(e[0]>m-5 for e in s),sum(e[1]=='C' for e in a),sum(e[1]=='R' for e in a),sum(e[1]=='P' for e in a),max(sum(e[2]=='l' for e in s),sum(e[2]=='v' for e in s)),cu.get('ou'),cu.get('l'),cu.get('v'),int(len(GT)>g)))
D=pd.DataFrame(R,columns='id liga f m g dif tir pue are t10 p10 t5 cor roj pal tmax ou ml mv y'.split())
for c in('ou','ml','mv'): D[c]=pd.to_numeric(D[c],errors='coerce')
D.to_pickle('dat/S.pkl'); print(D.id.nunique(),D.f.min(),D.f.max())
z=D[D.g==0]
for m in (15,20,25,30,35):
    q=z[z.m==m]; b=pd.cut(q.tir,[-1,1,3,5,7,9,12,99]); b2=pd.cut(q.pue,[-1,0,1,2,3,4,99]); b3=pd.cut(q.t10,[-1,0,1,2,3,4,5,99])
    fm=lambda b:' '.join(f'{str(k)[1:-1].replace(", ","-")}:{100*v["mean"]:.0f}%({int(v["size"])})' for k,v in q.groupby(b,observed=True).y.agg(['mean','size']).iterrows())
    print(f'0-0 min {m}: media {100*q.y.mean():.1f}% ({len(q)})\n   remates {fm(b)}\n   a puerta {fm(b2)}\n   últimos 10 {fm(b3)}')
    k=q[(q.tir>=9)&(q.pue>=4)&(q.t10>=4)]; print('   de todo a la vez (≥9, ≥4 a puerta, ≥4 en 10 min):',len(k),f'{100*k.y.mean():.0f}%' if len(k) else '')
