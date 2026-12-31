# Perfil de los casos conocidos. Uso: python3 perfil.py casos.csv
import sys,re,pandas as pd
C=pd.read_csv(sys.argv[1],sep=';'); C.columns=C.columns.str.strip(); print('casos',len(C))
C['con']=~C.num_amarilla.fillna('').astype(str).str.contains('sin tarjeta')
m=C.minuto.fillna('').astype(str); C['m']=pd.to_numeric(m,errors='coerce'); C['tarde']=m.str.contains('final')|(C.m>=80)
K=C[C.con]; q=K[K.m.notna()|K.tarde]; print('con tarjeta',len(K),'| minuto conocido',len(q),'| desde el 80:',int(q.tarde.sum()),f'{q.tarde.mean():.0%}','| mediana',q.m.median(), '| >=75',int((q.tarde|(q.m>=75)).sum()))
V=K[K.verificado_tm.astype(str).str.startswith('si')&K.m.notna()]; print('verificados con minuto',len(V),'desde 80',int(V.tarde.sum()),'mediana',V.m.median())
r=K.marcador.fillna('?').astype(str); print('marcador:',pd.Series(['victoria' if ('a favor' in x or 'victoria' in x) else 'derrota' if 'contra' in x else 'desconocido' if x in('?','') else 'empate' for x in r]).value_counts().to_dict())
d=r.str.extract(r'(\d)-(\d)').astype(float); a=r.str.contains('a favor'); print('ganando de 2 o más',int(((d[0]-d[1]).abs()>=2)[a].sum()),'de',int(a.sum()))
print('puesto:',K.linea.value_counts(dropna=False).to_dict()); print('motivo:',K.motivo.fillna('no consta').value_counts().to_dict())
print('prensa:',C.prensa.value_counts().to_dict()); b=C.base.astype(str); print('sancionado o multado:',int(b.str.contains('sancion|multa').sum()),'| admitido:',int(b.str.contains('admitido').sum()))
