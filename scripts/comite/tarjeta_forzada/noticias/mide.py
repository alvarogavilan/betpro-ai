# Mide el cruce según PROTOCOLO.md. Uso: python3 mide.py <cruce.pkl>
import sys,numpy as np,pandas as pd
B=pd.read_pickle(sys.argv[1]); B=B[B.prin&B.e_y.notna()].copy(); I=B[B.competition_id=='IT1'].copy(); B=B[B.competition_id!='IT1'].copy(); B['tarde']=B.tarde.fillna(0)
B['fase']=np.where(B.season<=2022,'ENTRENO',np.where(B.season<=2024,'ELEGIR','CIEGO'))
B['sin']=~(B.n1|B.n2|B.n3)
def m(x,c='y',e='e_y'):
    n=len(x)
    if not n: return 'n=0'
    r,E=x[c].sum(),x[e].sum(); return f'n={n:5d} real={r:5.0f} esp={E:6.1f} coc={r/E:4.2f} z={(r-E)/np.sqrt((x[e]*(1-x[e])).sum()):5.2f} acierto={r/n:5.1%} esperado={E/n:5.1%}'
def frente(a,b,c,e):
    k=b[c].sum()/b[e].sum(); E=a[e].sum()*k
    return f'frente a sin noticia x{a[c].sum()/E:4.2f} z={(a[c].sum()-E)/np.sqrt((a[e]*k*(1-a[e]*k)).sum()+ (a[e].sum()/b[e].sum())**2*b[c].sum()):5.2f}' if len(a) else ''
for c,e in(('y','e_y'),('tarde','e_tarde')):
    print('==',c)
    for g in('n1','n2','n3','n4','sin'):
        print(g,'TODO',m(B[B[g]],c,e),frente(B[B[g]],B[B.sin],c,e) if g!='sin' else '')
        for f in('ENTRENO','ELEGIR','CIEGO'): X=B[B.fase==f]; print('   ',f,m(X[X[g]],c,e),frente(X[X[g]],X[X.sin],c,e) if g!='sin' else '')
B['cal']=np.where((B.q1>=.5)&(B.rk2<4),'J',np.where(B.rk1<4,'G','R')) # misma definición que estudio.py
print('== por calendario'); 
for k in 'JGR':
    for g in('n1','n4','n2','sin'): X=B[(B.cal==k)&B[g]]; print(k,g,m(X))
print('== por liga')
for l in B.competition_id.unique():
    for g in('n1','n4','n2','sin'): X=B[(B.competition_id==l)&B[g]]; print(l,g,m(X))

print('== Italia (exploratorio)'); I['sin']=~(I.n1|I.n2|I.n3)
for g in('n1','n4','n2','n3','sin'): print(g,m(I[I[g]]),frente(I[I[g]],I[I.sin],'y','e_y') if g!='sin' else '')
