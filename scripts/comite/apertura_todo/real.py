"""Uso: real.py <dir sbr> <carpeta con apertura__ncaab_*.gz> <mapa/base.pkl>"""
import sys,io,glob,gzip,json,contextlib,os,numpy as np,pandas as pd
DS,DK,BA=sys.argv[1:4]; aqui=os.path.dirname(os.path.abspath(__file__)); sys.argv=['x','ncaab',DS,BA]
with contextlib.redirect_stdout(io.StringIO()): exec(open(aqui+'/estudio.py').read().replace('__file__',repr(aqui+'/estudio.py')))
C=['t%d'%k for k in range(1,9)]; T=D[(D.f==1)&D.to_o.notna()&D.to_c.notna()]; mu,sd=T[C].mean(),T[C].std(); W={}
for nom,y in(('A',T.to_c-T.to_o),('B',T.pt-T.to_o)):
    Z=np.c_[((T[C]-mu)/sd).clip(-4,4).fillna(0).values,np.ones(len(T))]; c=y.std()*4; w=np.linalg.solve(Z.T@Z+100*np.eye(9),Z.T@y.clip(-c,c)); p=Z@w; W[nom]=(w,np.quantile(p,.9),np.quantile(p,.1),np.quantile(p,.95),np.quantile(p,.05))
print({k:[round(float(x),2) for x in v[1:]] for k,v in W.items()})
E['id']=E.id.astype(str); I=E.set_index('id'); R=[]; MAL=[]; HS=(30,24,18,12,9,6,4,2)
for f in sorted(glob.glob(DK+'/apertura__ncaab_*.gz')):
    for l in gzip.open(f,'rt'):
        r=json.loads(l)
        if r['id'] not in I.index: continue
        g=I.loc[r['id']]
        if any((float(m['y'])>.5 if str(m['y']) not in('yes','no') else m['y']=='yes')!=(g.pt>m['L']) for m in r['m'] if m['y'] not in(None,'') and m['L']): MAL.append(r['id']); continue
        t0=g.t0.timestamp()
        if g.t1!=g.t1: continue
        for h in HS:
            o=[]
            for m in r['m']:
                v=[x for x in m['v'] if x[0]<=t0-h*3600 and x[0]>t0-(h+8)*3600 and x[1] and x[2]]
                if v and 0<v[-1][1]<v[-1][2]<1 and v[-1][2]-v[-1][1]<=.0601: o.append((m['L'],v[-1][1],v[-1][2]))
            if not o: continue
            for L,b,a in o:
                mid=(a+b)/2
                if not .3<mid<.7: continue
                eq=L+(mid-.5)*28    # línea justa del mercado a esa hora (sd ≈ 11 puntos)
                R.append(dict(id=r['id'],h=h,L=L,b=b,a=a,mid=mid,leq=eq,tem=int(g.temp),pt=g.pt,f=g.fecha,t0=g.t0,ap=g.to_o,ci=g.to_c,**{c:g[c] for c in C}))
R=pd.DataFrame(R); PRI=set(json.load(open(aqui+'/primera.json'))); R['nue']=~R.id.isin(PRI); R['d']=(R.mid-.5).abs(); R=R.sort_values('d').groupby(['id','h'],as_index=False).first(); print('cruce malo (fuera)',len(set(MAL)),'| partidos con precio',R.id.nunique(),R.groupby('tem').id.nunique().to_dict())
R['v1']=R.t1+R.ap-R.leq; R['v3']=R.t3+R.ap-R.leq
def pred(R,nom,ap=False):
    X=R[C].copy()
    if not ap: X['t1'],X['t3']=R.v1,R.v3
    return np.c_[((X-mu)/sd).clip(-4,4).fillna(0).values,np.ones(len(R))]@W[nom][0]
com=lambda p:p+.07*p*(1-p); R['uo']=np.where(R.pt>R.L,1/com(R.a)-1,-1.); R['uu']=np.where(R.pt<R.L,1/com(1-R.b)-1,-1.)
p=pred(R,'B'); w,hi,lo,_,_=W['B']; print('\nPRINCIPAL solo partidos nuevos',{h:fm(inf(np.r_[R.uo[(R.h==h)&R.nue&(p>=hi)],R.uu[(R.h==h)&R.nue&(p<=lo)]])) for h in HS})
for nom in 'BA':
    for et,ap in(('HUECO con la línea de esa hora',False),('señal de la salida, jugada a esa hora',True)):
        p=pred(R,nom,ap); w,hi,lo,h5,l5=W[nom]; print('\n==',nom,et)
        for h in HS:
            m=(R.h==h).values; s=[]
            for a,b in((hi,lo),(h5,l5)):
                u=np.r_[R.uo[m&(p>=a)],R.uu[m&(p<=b)]]; te=np.r_[R.tem[m&(p>=a)],R.tem[m&(p<=b)]]; s.append(fm(inf(u))+' '+str({int(t):fm(inf(u[te==t])) for t in np.unique(te)}))
            print(f'{h:2d} h 10%',s[0],'| 5%',s[1],'| Más',fm(inf(R.uo[m&(p>=hi)])),'Menos',fm(inf(R.uu[m&(p<=lo)])),'| resto Más/Menos',fm(inf(R.uo[m&(p<hi)&(p>lo)])),fm(inf(R.uu[m&(p<hi)&(p>lo)])))
g=R[R.id.isin(R[(R.h==24)].id)].copy(); g['mov']=(g.leq-g.ap)/(g.ci-g.ap).where((g.ci-g.ap).abs()>=2); print('\nparte del camino salida→cierre ya hecha (mediana, partidos que se mueven 2+):',g.groupby('h').mov.median().round(2).to_dict()); print('hora de España del aviso a 12 h',(R[R.h==12].t0.dt.tz_convert('Europe/Madrid')-pd.Timedelta(hours=12)).dt.hour.value_counts().sort_index().to_dict())
