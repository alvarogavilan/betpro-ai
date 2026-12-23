from com import *
FI=[]
def ev(d,nom,mask,lado,pr='ap'):
    c=('lo','oo','ou') if pr=='ap' else ('lv','vo','vu')
    q=d[mask&d[c[0]].notna()&d[c[1]].notna()&d[c[2]].notna()]
    r=fila(q,FASES,lado,c); FI.append([nom,lado,pr]+r)
FASES=['E','L']
def informe(minE=100,minL=60,top=12,ciego=None):
    f=pd.DataFrame(FI,columns=['s','lado','pr']+[a+b for b in FASES for a in('n','roi','z')])
    ok=f[(f.nE>=minE)&(f.nL>=minL)]
    pa=ok[(ok.roiE>0)&(ok.roiL>0)&(ok.zE>1)&(ok.zL>1)]
    print('variantes',len(f),'evaluables',len(ok),'pasan E+L',len(pa),'azar ~%.1f (sin margen)'%(len(ok)*.0252))
    k=ok.assign(m=np.minimum(ok.zE,ok.zL)).sort_values('m',ascending=False).head(top)
    for _,r in k.iterrows(): print(f'{r.s[:52]:52s} {r.lado} {r.pr} '+' '.join(f'{b} {int(r["n"+b]):5d} {r["roi"+b]*100:+6.1f} {r["z"+b]:+4.1f}' for b in FASES))
    return f,pa
