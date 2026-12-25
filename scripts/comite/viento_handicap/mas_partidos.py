"""Uso: mas_partidos.py <dir nfl-viento-plus>"""
import os,io,contextlib,sys
s=open(os.path.dirname(os.path.abspath(__file__))+'/../nfl_viento_estadio/estudio.py').read()
with contextlib.redirect_stdout(io.StringIO()): exec(s[:s.index('def r(d)')])
G=G[G.season>=2009].copy(); N=pd.read_csv(sys.argv[1]+'/games.csv',low_memory=False)
if 'temp' not in G: G=G.merge(N[['game_id','temp']],on='game_id')
G['dif']=G.total-G.total_line; mes=pd.to_datetime(G.gameday).dt.month; z=lambda v:v.mean()/(v.std()/len(v)**.5) if len(v)>5 else 0
def x(d,k,q): return np.where(d.dif<k,q-1,np.where(d.dif==k,0,-1))
def fila(n,d):
    if len(d)<30: print(n,len(d)); return
    v=pd.Series(x(d,5,1.48),d.index); A=v[d.fase!='C']; C=v[d.fase=='C']; ok=v[d.fase=='E'].mean()>0 and v[d.fase=='L'].mean()>0 and z(A)>1.65 and C.mean()>0 and z(C)>1.65
    print(f"{n:28s} n {len(d):4d} ({len(d)/18:.0f}/temp) +5: {(v>0).sum()/(v!=0).sum():.1%} {100*v.mean():+.1f}% z {z(v):+.2f} [E {100*v[d.fase=='E'].mean():+.1f} L {100*v[d.fase=='L'].mean():+.1f} C {100*C.mean():+.1f} z {z(C):+.2f}] | +3 a 1,60 {100*x(d,3,1.6).mean():+.1f}% | línea {100*x(d,0,1.87).mean():+.1f}% {'<<< APRUEBA' if ok else ''}")
b=G.bruto; c=b<10; t=G.temp
print('REFERENCIA'); fila('viento ≥10 (la regla)',G[b>=10]); fila('  10-12',G[(b>=10)&(b<12)]); fila('  12-15',G[(b>=12)&(b<15)]); fila('  ≥15',G[b>=15]); fila('todo sin viento (<10)',G[c]); fila('  <6',G[b<6])
print('NUEVAS')
for n,m in(('viento 6-8',(b>=6)&(b<8)),('viento 8-9',(b>=8)&(b<9)),('viento 9-10',(b>=9)&c),('viento 8-10',(b>=8)&c),('frío ≤25 °F',c&(t<=25)),('frío ≤32 °F',c&(t<=32)),('calor ≥80 °F',c&(t>=80)),('calor ≥85 °F',c&(t>=85)),('frío ≤32 y viento 6-10',c&(b>=6)&(t<=32)),('total ≥48',c&(G.total_line>=48)),('total ≤38',c&(G.total_line<=38)),('diciembre-febrero',c&mes.isin([12,1,2]))): fila(n,G[m])
