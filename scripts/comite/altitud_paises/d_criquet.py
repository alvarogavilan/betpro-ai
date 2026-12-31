"""D. Críquet: Sudáfrica en casa contra visitantes de fuera, meseta (Johannesburgo, Centurion, Bloemfontein, Potchefstroom, Benoni) frente a costa. Uso: d_criquet.py <sa.json (cricsheet)>. Sin cuotas."""
import json,sys,numpy as np,pandas as pd
A={'Johannesburg':1,'Centurion':1,'Bloemfontein':1,'Potchefstroom':1,'Benoni':1,'Kimberley':1,'Cape Town':0,'Durban':0,'Port Elizabeth':0,'Gqeberha':0,'East London':0,'Paarl':0,'Chatsworth':0}
AF={'Zimbabwe','Kenya','Namibia','Ireland','Netherlands','Bangladesh','Scotland','Canada','United Arab Emirates','Thailand'}
F=[f for f in json.load(open(sys.argv[1])) if f['c'] in A]; R=[]
for f in F:
    b=[t for t in f['t'] if t!='South Africa'][0]; k={'IT20':'T20','T20':'T20','ODI':'ODI','Test':'Test'}.get(f['k']);
    if not k or b in AF: continue
    w=f['o'].get('winner'); i=f['inn']; R.append(dict(g=f['g'],k=k,al=A[f['c']],y=int(f['d'][:4]),gana=np.nan if w is None else w=='South Africa',r1=i[0][1] if i else np.nan,ent=(i[0][4]>=(110 if k=='T20' else 280)) if i else False,six=sum(x[3] for x in i),bl=sum(x[4] for x in i),r=sum(x[1] for x in i),wk=sum(x[2] for x in i)))
D=pd.DataFrame(R); print('partidos',len(D))
for (g,k),x in D.groupby(['g','k']):
    for a in(1,0):
        z=x[x.al==a]; n=z.gana.count(); print(g,k,'MESETA' if a else 'costa ',f'n {len(z)} · gana Sudáfrica {z.gana.mean()*100:.1f} % de {n} con ganador (±{50/max(n,1)**.5*2:.0f}) · 1.ª entrada {z.r1.mean():.0f} · carreras por 100 bolas {z.r.sum()/z.bl.sum()*100:.1f} · seises por 100 bolas {z.six.sum()/z.bl.sum()*100:.2f} · bolas por wicket {z.bl.sum()/z.wk.sum():.1f}')
