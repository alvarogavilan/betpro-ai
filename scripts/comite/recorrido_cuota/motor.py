"""Motor común. Uso: motor.py kalshi|poly. Mercado: dict(ev,tipo,fin,res,d=[[dia,bidH,bidL,bidC,askH,askL,askC,vol]])."""
import sys,json,gzip,glob,re,pickle,numpy as np,pandas as pd
DIR='/home/user/ag_datos/recorrido/'
def tipo(s,t,tg):
    x=' '.join([s or '',t or '',' '.join(tg or [])]).lower()
    for n,r in(('premios',r'\bmvp\b|award|heisman|rookie|cy young|coach of|player of|ballon|golden|\bpoty\b|trophy'),('golf',r'golf|pga|masters|liv\b'),('tenis',r'tennis|atp|wta|wimbledon|roland|grand slam'),('motor',r'\bf1\b|formula|nascar|indycar|motogp|motorsport'),('esports',r'esport|league of legends|counter|cs2|dota|valorant|\blol\b'),('universitario',r'college|ncaa|march madness|\bcfp\b'),('futbol',r'soccer|premier league|champions league|la ?liga|bundesliga|serie a|ligue|uefa|fifa|world cup|\bepl\b|\bucl\b|\bmls\b'),('usa',r'nba|nfl|mlb|nhl|super bowl|stanley|world series|basketball|football|baseball|hockey|wnba'),('lucha',r'ufc|mma|boxing')):
        if re.search(r,x): return n
    return 'otros'
def fee(p): return .07*p*(1-p)
PB=((.02,.04,'25-50'),(.04,.07,'14-25'),(.07,.12,'8-14'),(.12,.2,'5-8')); DB=((3,7),(7,30),(30,90),(90,2000)); K=(1.5,2,3)
def entradas(m):
    a=np.array([[np.nan if v is None else v for v in r[:7]] for r in m['d']],float)
    if len(a)<2: return
    t=a[:,0]; bh,bc,ac=a[:,1],a[:,3],a[:,6]; mid=(bc+ac)/2; falta=(m['fin']-t)/86400; vol=np.cumsum([r[7] or 0 for r in m['d']]); ok=(bc>0)&(ac>0)&(ac-bc<=.4*mid)&(ac>=bc)&(vol>0); hechos=set(); ult=len(a)-1
    for i in range(ult):
        if not ok[i] or not(.02<=ac[i]<.2) or falta[i]<3 or vol[i]<m.get('corte',0): continue   # corte: volumen que garantiza estar en la muestra sin mirar al futuro
        p=next(n for l,h,n in PB if l<=ac[i]<h); d=next(x for x in DB if x[0]<=falta[i]<x[1]); j=np.searchsorted(t,t[i]-7*86400); mo=mid[i]/mid[j] if i and ok[j] and t[i]-t[j]>=5*86400 else np.nan
        for c in('todas','subio','bajo'):
            if c=='subio' and not mo>=1.2 or c=='bajo' and not mo<=.8: continue
            key=(p,d,c)
            if key in hechos: continue
            hechos.add(key); e=ac[i]; ce=e+fee(e); r=dict(ev=m['ev'],tipo=m['tipo'],fin=m['fin'],dia=t[i],p=p,d=f'{d[0]}-{d[1]}',c=c,e=e,hor=(ac[i]-bc[i])/mid[i],res=m['res'],n_final=m['res']/ce-1,b_final=m['res']/mid[i]-1)
            for k in K:
                z=np.flatnonzero(bh[i+1:]>=k*e-1e-9); r[f'n_{k}x']=((k*e-fee(k*e))/ce-1) if len(z) else r['n_final']; r[f'l_{k}x']=len(z)>0; z=np.flatnonzero(ok[i+1:]&(mid[i+1:]>=k*mid[i])); r[f'b_{k}x']=mid[i+1+z[0]]/mid[i]-1 if len(z) else r['b_final']
            for g in(3,7,30):
                z=np.flatnonzero(t[i+1:]>=t[i]+g*86400)
                if len(z) and ok[i+1+z[0]]: q=i+1+z[0]; r[f'n_{g}d']=(bc[q]-fee(bc[q]))/ce-1; r[f'b_{g}d']=mid[q]/mid[i]-1
                elif len(z)==0: r[f'n_{g}d'],r[f'b_{g}d']=r['n_final'],r['b_final']
                else: q=i+1+z[0]; v=bc[q] if bc[q]>0 else 0; r[f'n_{g}d']=(v-fee(v))/ce-1; r[f'b_{g}d']=(np.nanmean([bc[q],ac[q]]) if ac[q]>0 else v)/mid[i]-1
            no=1-bc[i]; r['no']=(1-m['res'])/(no+fee(no))-1; r['falta']=falta[i]; r['pno']=no
            if 1:
                j1=i+1; o=bc[i]; al=a[j1,5]
                r['m_ok']=bool(o>0 and al>0 and al<=o+1e-9)
                if r['m_ok']:
                    co=o+fee(o)/4; r['m_final']=m['res']/co-1
                    for k in K: r[f'm_{k}x']=((k*o-fee(k*o)/4)/co-1) if (bh[j1+1:]>=k*o-1e-9).any() else r['m_final']
            yield r
def st(x,k):
    x=x.astype(float); m=x.mean(); e=np.sqrt(((x-m).groupby(k).sum()**2).sum())/len(x); return m,(m/e if e>0 else 0),k.nunique()
def informe(M,nom):
    X=pd.DataFrame([r for m in M for r in entradas(m)]); f=np.sort(X.drop_duplicates('ev').fin.values); c1,c2=f[len(f)//2],f[3*len(f)//4]; X['f']=np.where(X.fin<c1,'E',np.where(X.fin<c2,'L','C')); X.to_pickle(DIR+nom+'_ent.pkl'); print(nom,'mercados',len(M),'eventos',X.ev.nunique(),'entradas',len(X),'cortes',str(pd.to_datetime(c1,unit='s'))[:10],str(pd.to_datetime(c2,unit='s'))[:10]); SA=['1.5x','2x','3x','3d','7d','30d','final']
    T=X[X.c=='todas']; print('\nDe cada 100: cuántas se pueden vender a 1,5x/2x/3x, cuántas ganan, y qué queda (neto | a precio medio sin costes)')
    for d in X.d.unique():
        for _,_,p in PB:
            x=T[(T.d==d)&(T.p==p)]
            if len(x)>=50: print(f'{d:>7} días, cuota {p:>5}: n {len(x):5d} ev {x.ev.nunique():4d} | '+' '.join(f'{k}x {100*x[f"l_{k}x"].mean():.0f}' for k in K)+f' gana {100*x.res.mean():.1f} | neto '+' '.join(f'{s} {100*x["n_"+s].mean():+.0f}' for s in SA)+' | medio '+' '.join(f'{s} {100*x["b_"+s].mean():+.0f}' for s in SA))
    O=[]
    for tp in['todos']+sorted(X.tipo.unique()):
        for (d,p,c),x in (X if tp=='todos' else X[X.tipo==tp]).groupby(['d','p','c']):
            g={q:x[x.f==q] for q in 'ELC'}
            if min(len(g['E']),len(g['L']))<100 or min(g['E'].ev.nunique(),g['L'].ev.nunique())<30: continue
            for s in SA:
                r=dict(tipo=tp,d=d,p=p,c=c,s=s)
                for q in 'ELC':
                    if len(g[q])>5: a,z,ne=st(g[q]['n_'+s],g[q].ev); r.update({'n'+q:len(g[q]),'ev'+q:ne,'r'+q:round(100*a,1),'z'+q:round(z,2),'b'+q:round(100*g[q]['b_'+s].mean(),1)})
                O.append(r)
    print('\nA3, comprar el NO y esperar'); ON=[]
    for (d,p),x in T.groupby(['d','p']): a_,z_,ne=st(x['no'],x.ev); print(f'{d:>7} días, cuota {p:>5}: n {len(x)} ev {ne} | acierta {100*(1-x.res.mean()):.1f}% a {1/x.pno.mean():.2f} | ROI {100*a_:+.1f}% (z {z_:.1f}) | días parado {x.falta.median():.0f}')
    for tp in['todos']+sorted(X.tipo.unique()):
        for (d,p,c),x in (X if tp=='todos' else X[X.tipo==tp]).groupby(['d','p','c']):
            g={q:x[x.f==q] for q in 'ELC'}
            if min(len(g['E']),len(g['L']))<100 or min(g['E'].ev.nunique(),g['L'].ev.nunique())<30: continue
            r=dict(tipo=tp,d=d,p=p,c=c)
            for q in 'ELC':
                if len(g[q])>5: a_,z_,ne=st(g[q]['no'],g[q].ev); r.update({'n'+q:len(g[q]),'ev'+q:ne,'r'+q:round(100*a_,1),'z'+q:round(z_,2)})
            ON.append(r)
    if ON: ON=pd.DataFrame(ON); print('variantes del NO',len(ON)); print(ON[(ON.rE>0)&(ON.zE>1)&(ON.rL>0)&(ON.zL>1)].to_string())
    print('\nA2, órdenes puestas'); Z=X[X.m_ok==True]; OM=[]
    for (d,p),x in Z[Z.c=='todas'].groupby(['d','p']): print(f'{d:>7} días, cuota {p:>5}: se cumplen {100*len(x)/max(1,len(T[(T.d==d)&(T.p==p)])):.0f}% n {len(x)} ev {x.ev.nunique()} | '+' '.join(f"{s_} {100*st(x['m_'+s_],x.ev)[0]:+.0f}% (z {st(x['m_'+s_],x.ev)[1]:.1f})" for s_ in('1.5x','2x','3x','final')))
    for tp in['todos']+sorted(Z.tipo.unique()):
        for (d,p,c),x in (Z if tp=='todos' else Z[Z.tipo==tp]).groupby(['d','p','c']):
            g={q:x[x.f==q] for q in 'ELC'}
            if min(len(g['E']),len(g['L']))<100 or min(g['E'].ev.nunique(),g['L'].ev.nunique())<30: continue
            for s_ in('1.5x','2x','3x','final'):
                r=dict(tipo=tp,d=d,p=p,c=c,s=s_)
                for q in 'ELC':
                    if len(g[q])>5: a_,z_,ne=st(g[q]['m_'+s_],g[q].ev); r.update({'n'+q:len(g[q]),'ev'+q:ne,'r'+q:round(100*a_,1),'z'+q:round(z_,2)})
                OM.append(r)
    if OM: OM=pd.DataFrame(OM); print('variantes con orden puesta',len(OM)); print(OM[(OM.rE>0)&(OM.zE>1)&(OM.rL>0)&(OM.zL>1)].to_string())
    O=pd.DataFrame(O); print('\nvariantes con muestra:',len(O)); 
    if not len(O): return
    P=O[(O.rE>0)&(O.zE>1)&(O.rL>0)&(O.zL>1)]; print('pasan ENTRENO y ELEGIR:',len(P)); print(P.to_string()); Q=O[(O.bE>0)&(O.bL>0)&(O.bC>0)]; print('positivas en las tres épocas a precio medio sin costes:',len(Q),'de',len(O)); O.to_pickle(DIR+nom+'_var.pkl')
if __name__=='__main__':
    M=[]
    if sys.argv[1]=='kalshi':
        V=[]
        for f in sorted(glob.glob(DIR+'kalshi/recorrido__*.jsonl.gz')):
            W=[json.loads(l) for l in gzip.open(f,'rt')]; co=np.quantile([w['v'] for w in W[-200:]],.95); print(f[-16:],len(W),'corte de volumen',round(co)); [w.update(corte=float(co)) for w in W]; V+=W
        fin={}
        for v in V: fin[v['e']]=max(fin.get(v['e'],0),v['b'])
        M=[dict(corte=v['corte'],ev=v['e'],tipo=tipo(v['s'],v['st'],v['tg']),fin=fin[v['e']],res=float(v['r']=='yes'),d=[[c[0],c[1],c[2],c[3],c[4],c[5],c[6],c[8]] for c in v['c']]) for v in V if v['r'] in('yes','no')]
    else: M=pickle.load(open(DIR+'poly_m.pkl','rb'))
    informe(M,sys.argv[1])
