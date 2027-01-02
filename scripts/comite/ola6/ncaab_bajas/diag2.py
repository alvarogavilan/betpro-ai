"""Diagnóstico (todo ya abierto): ¿se podía saber? Regla R61≥3 del total y E≥1,5 del hándicap."""
import sys; sys.argv=['x']; exec(open('estudio.py').read().split("if __name__")[0])
P=pd.read_pickle('datos/V_m.pkl'); G=pd.read_pickle('datos/G_m.pkl'); gi=P.gi.values; n=len(G); ok=G.ok.values[gi]; X=M.X; u_=lambda x,c:M.uT(x>=c,x<=-c)
def xs(k,c='ef_t',s=1):
    v=pd.Series(np.bincount(gi,np.where(k,P[c],0.),n)); return X.index.map((v*np.where(G.casa|(s==1),1,-1)).groupby(G.g.values).sum()).values.astype(float)
ve=[M.epo==e for e in(1,2,3)]; L=lambda nm,u,kk=True:print(f'{nm:62s}',' | '.join(F(M.res(u,kk&e)) for e in ve))
B=((P.gp>=8)&(P.am>=20)).values; f=P.falt.values; ju=P.ju.values; ti=P.ti.values
r=xs(B&(f<=10)&~ju&ok); print('control igual a R61:',np.abs(r-M.t('R61')).max().round(6))
for c in(1.5,2,2.5,3,3.5,4): L(f'R61 corte {c}',u_(r,c))
print('-- lo que se puede saber antes, con la misma definición (≥8 partidos, ≥20 min), corte 3')
for a,b in((1,10),(2,10),(3,10),(5,10)): x=xs(B&(f>=a)&(f<=b)); L(f'supongo fuera: ya faltó {a}-{b}',u_(x,3)); y=xs(B&(f>=a)&(f<=b)&~ju&ok); L('    y de verdad faltan todos',u_(x,3),np.abs(x-y)<1e-6); L('    y alguno juega',u_(x,3),np.abs(x-y)>=1e-6)
print('-- lo que se ve al salir el quinteto: titular fijo (≥60 %) que no sale de titular')
T=B&(P.stt>=.6).values
for nm,k in(('faltó el anterior',(f>=1)&(f<=10)),('jugó el anterior',f==0)): q=T&k&ok&~ti; print(f'   {nm}: no sale de titular n {q.sum()}, de ellos no juega nada {100*(~ju[q]).mean():.0f} %')
for c in(2,3): L(f'titular fijo que no sale en el quinteto, corte {c}',u_(xs(T&(f<=10)&ok&~ti),c))
L('  solo si ya faltó el anterior, corte 3',u_(xs(T&(f>=1)&(f<=10)&ok&~ti),3)); L('titulares + resto supuesto si ya faltó ≥2, corte 3',u_(xs(B&(f<=10)&np.where(P.stt>=.6,ok&~ti,f>=2)),3))
print('-- hándicap: titular fijo de ≥15 min que jugó el anterior y hoy no sale en el quinteto'); B2=((P.gp>=5)&(P.am>=15)&(P.stt>=.6)).values
h=lambda x,c:M.uH(x<=-c,x>=c)
for c in(1.5,2): L(f'corte {c}',h(xs(B2&(f==0)&ok&~ti,'ef_m',0),c))
print('-- partes oficiales: partido de liga entre equipos de liga grande'); D=pd.read_pickle('/home/user/datos_bh/ncaab.pkl'); co=X.index.isin(D.id[D.conf].astype('int64')); e1=M.m('E')
for nm,k in(('2007-22',X.temp<=2022),('2023-24 en adelante',X.temp>=2023),('2024-25 en adelante',X.temp>=2024)):
    k=k.values&co&(M.niv==3); print(f'   {nm}: total R61≥3',F(M.res(u_(r,3),k)),'· R61≥2',F(M.res(u_(r,2),k)),'· hándicap E≥1,5',F(M.res(h(e1,1.5),k)))
q=(np.abs(r)>=3); print('apuestas R61≥3 por temporada',pd.Series(X.temp.values[q]).value_counts().sort_index().to_dict())
