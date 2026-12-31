"""Uso: prueba.py <dir con T8,TB,T6.pkl>  Prueba limpia escrita en PROTOCOLO_REGLAS.md"""
import sys,warnings,numpy as np,pandas as pd; warnings.filterwarnings("ignore",category=FutureWarning)
from sklearn.linear_model import LogisticRegression
D=sys.argv[1]; V=('y','tarde','t80'); N={'y':'todo','tarde':'≥70','t80':'≥80'}; cuenta=[0]
def modelo(A,aps=True):
    X=pd.concat([A[['tasa','casa','jor']],((A.el-A.er)/100).rename('dif'),(A.minutes_played/90).rename('mi'),pd.get_dummies(A.competition_id,dtype=float),pd.get_dummies(A.season,prefix='s',dtype=float),*[(A.lleva==j).astype(float).rename(f'l{j}') for j in range(1,10)],*([A.ap.astype(float),A.ap2.astype(float)] if aps else [])],axis=1).fillna(0); mu,sd=X.mean(),X.std().replace(0,1); Z=((X-mu)/sd).values
    for v in V: A[('e_' if aps else 'f_')+v]=LogisticRegression(C=10,max_iter=400).fit(Z,A[v]).predict_proba(Z)[:,1]
def prep(A,ligas=None):
    A['top']=A.el>=A.groupby(['competition_id','season']).el.transform(lambda s:s.quantile(.8))
    if ligas: A=A[ligas(A)]
    A=A[~((A.competition_id=='GB1')&(A.jor>32))&~((A.competition_id=='SC1')&(A.season>=2018)&(A.jor>19))].copy(); A['ap']=A.ap.astype(bool)&(A.jor<=A.lim); A['ap2']=A.ap2.astype(bool); modelo(A); modelo(A,False); A['G1']=(A.q1>=.5)&(A.rk2<4); A['G2']=A.rk1<4; return A
def c1(a,v,p='e_'):
    if len(a)<15: return f'(n {len(a)})'
    e=a[p+v]; return f'{a[v].sum()/e.sum():.2f} (z {(a[v].sum()-e.sum())/np.sqrt((e*(1-e)).sum()):+.1f}; {a[v].mean()*100:.1f} %)'
def fila(t,a): cuenta[0]+=1; print(f'  {t:34s} n {len(a):6d} | '+' | '.join(f'{N[v]} {c1(a,v)}' for v in V))
def azar(A,f,v,R=2000):
    Z=A[f&A.lleva.between(1,7)].reset_index(drop=True); L=Z.ap.values; y,e=Z[v].values.astype(float),Z['e_'+v].values; ix=list(Z.groupby(['club','season']).indices.values()); r=np.random.default_rng(1); s=np.empty(R); real=y[L].sum()/e[L].sum(); ix=[(q,int(L[q].sum())) for q in ix]; ix=[(q,c) for q,c in ix if c]
    for i in range(R):
        w=np.concatenate([r.choice(q,c,replace=False) for q,c in ix]); s[i]=y[w].sum()/e[w].sum()
    return f'real {real:.2f}, azar {s.mean():.2f}, lo supera el {(s>=real).mean()*100:.1f} %'
def bloque(nom,A,por=True):
    print(f'\n######## {nom}: {len(A)} actuaciones, tasa {A.y.mean()*100:.1f} %'); no=~A.ap&~A.ap2
    print('  apercibidos, cualquier calendario, contra un modelo que no sabe que lo están:',' | '.join(f'{N[v]} {c1(A[A.ap],v,"f_")}' for v in V)); print('    ídem equipos grandes:',' | '.join(f'{N[v]} {c1(A[A.ap&A.top],v,"f_")}' for v in V))
    for g,t in(('G1','G1 pierde fácil, después grande'),('G2','G2 se perdería el grande')):
        print(' ',t); fila('apercibido, TODOS',A[A[g]&A.ap]); fila('apercibido, GRANDES',A[A[g]&A.ap&A.top]); fila('control, TODOS',A[A[g]&no]); fila('control, GRANDES',A[A[g]&no&A.top])
    k=A.G1&A.top; print('  control GRANDES por amarillas que faltan:',' | '.join(f'faltan {j}: ≥70 {c1(A[k&no&(A.um-A.lleva==j)],"tarde")}' for j in(2,3,4,5)),'| ya sancionado (1.er ciclo pasado):',c1(A[k&no&(A.lleva>=A.um)],'tarde'))
    if por:
        for l,z in A.groupby('competition_id'): fila(f'{l} G1 apercibido GRANDES',z[z.G1&z.ap&z.top]); fila(f'{l} G1 apercibido TODOS',z[z.G1&z.ap])
    print('  azar G1 GRANDES:',' || '.join(N[v]+' '+azar(A,k,v) for v in V)); print('  2.º ciclo'); fila('G1, 2.º ciclo, TODOS',A[A.G1&A.ap2]); fila('G1, 2.º ciclo, GRANDES',A[A.G1&A.ap2&A.top]); fila('G2, 2.º ciclo, TODOS',A[A.G2&A.ap2])
def vivo(nom,A):
    for m in(0,70,80):
        s=A[(A.red_cards==0)|(A.y==1)] if m else A; s=s[(s.minutes_played>=m)&~(s.minute<m)] if m else s; v='y'
        f=lambda k:f'{s[k][v].mean()*100:.1f} % (n {k.sum()}, cuota ≥ {1/max(s[k][v].mean(),1e-9):.1f})'
        print(f'  {nom} desde el {m}: G1+grande+apercibido {f(s.G1&s.top&s.ap)} | G1+apercibido {f(s.G1&s.ap)} | cualquiera {f(s.y>=0)}')
if __name__=='__main__':
    T8=pd.read_pickle(D+'/T8.pkl'); exacta=lambda A:A.competition_id.isin(['NL1','TR1','RU1','UKR1','SC1'])|((A.competition_id=='FR1')&(A.season>=2025))
    A=prep(T8.copy(),exacta); bloque('A. LIMPIAS, regla exacta (NL TR RU UKR SC y FR 2025)',A); a=A[A.G1&A.top&A.ap]; print('  A por época',{p:c1(a[a.season.between(*p)],'tarde') for p in((2012,2016),(2017,2020),(2021,2025))}); vivo('A',A)
    B=prep(pd.read_pickle(D+'/TB.pkl'),lambda A:A.competition_id.isin(['BRA1','PL1','SA1','SER1','TS1'])); bloque('B. LIMPIAS 2024-25 (BRA PL SA SER TS)',B); vivo('B',B)
    C=prep(T8.copy(),lambda A:(A.competition_id=='DK1')|((A.competition_id=='FR1')&(A.season<2025))); bloque('C. regla aproximada (FR 3 en 10, DK puntos)',C)
    G=prep(T8.copy(),lambda A:A.competition_id=='GR1'); bloque('D. contraste: Grecia, el club elige cuándo cumple',G,False)
    S=prep(pd.read_pickle(D+'/T6.pkl')); bloque('YA VISTAS (ES GB IT L1 PO BE), Italia con su umbral',S); i=S[(S.competition_id=='IT1')&(S.season<2015)]; fila('IT 2012-14, umbral 4, TODOS',i[i.G1&i.ap]); fila('IT 2012-14, umbral 4, GRANDES',i[i.G1&i.ap&i.top]); vivo('VISTAS',S)
    print('\nfilas de resultados (×3 tramos):',cuenta[0])
