import sys;sys.path.insert(0,'/home/user/ag_datos/ola4/futbol')
from comun import *
d=pd.read_pickle(O+'fd.pkl');d=d[d.f>='2005-07-01'].reset_index(drop=True)
n=pd.DataFrame({'div':d.Div,'f':d.f,'h':d.HomeTeam,'a':d.AwayTeam,'gh':d.FTHG.astype(float),'ga':d.FTAG.astype(float),'hr':d.HR,'ar':d.AR,'temp':d.temp})
n['m']=n.gh-n.ga;n['g']=n.gh+n.ga
def rell(a,b):return d[a].fillna(d[b]).astype(float)
def q(c):return d[c].astype(float).where(lambda x:(x>1)&(x<1000))
for s in 'HDA':
    n['b'+s]=q('B365'+s);n['v'+s]=rell('Avg'+s,'BbAv'+s);n['bc'+s]=q('B365C'+s);n['vc'+s]=q('AvgC'+s)
    n['p'+s]=q('PS'+s).fillna(q('BFE'+s));n['pc'+s]=q('PSC'+s).fillna(q('BFEC'+s))
    ot=[x+s for x in 'GB IW SB WH BW LB SJ VC BS SO PS BF 1XB BFD BMGM BV CL PP SKB'.split() if x+s in d]
    M=d[ot].astype(float).where(lambda x:x>1);n['o'+s]=M.max(axis=1);n['no'+s]=M.notna().sum(axis=1)
for k,x in(('O','>2.5'),('U','<2.5')):
    n['b'+k]=q('B365'+x);n['v'+k]=rell('Avg'+x,'BbAv'+x);n['bc'+k]=q('B365C'+x);n['vc'+k]=q('AvgC'+x);n['p'+k]=q('P'+x).fillna(q('BFE'+x))
n['l']=rell('AHh','BbAHh');n['lc']=d.AHCh.astype(float)
for k in 'HA':
    n['bh'+k]=q('B365AH'+k);n['vh'+k]=rell('AvgAH'+k,'BbAvAH'+k);n['bch'+k]=q('B365CAH'+k);n['vch'+k]=q('AvgCAH'+k);n['ph'+k]=q('PAH'+k).fillna(q('BFEAH'+k))
n.loc[n.temp<'1920',['bhH','bhA','bO','bU']]=np.nan
for p in('v','b','p','vc','bc','pc'):
    for s,x in zip('HDA',potencia(n[p+'H'],n[p+'D'],n[p+'A'])):n['j'+p+s]=x
for p in('v','b','p','vc','bc'):
    for s,x in zip('OU',potencia(n[p+'O'],n[p+'U'])):n['j'+p+s]=x
    for s,x in zip('HA',potencia(n[p+'hH'],n[p+'hA'])):n['j'+p+'h'+s]=x
n['lam']=lam(n.jvO);n['lamc']=lam(n.jvcO);n['S']=sup(n.l,n.jvhH);n['Sc']=sup(n.lc,n.jvchH)
T={**dict.fromkeys('E0 D1 I1 SP1 F1'.split(),'grandes'),**dict.fromkeys('E1 D2 I2 SP2 F2'.split(),'segundas'),**dict.fromkeys('N1 B1 P1 T1 G1 SC0'.split(),'pequeñas'),**dict.fromkeys('E2 E3 EC SC1 SC2 SC3'.split(),'modestas')}
n['tam']=n['div'].map(T);n.to_pickle(O+'n.pkl')
print(n.shape);print(n[['jvH','jbH','jpH','jvO','jbO','jvhH','jbhH','jvcH','jbchH','lam','S','Sc']].describe().T.to_string())
e=n[n.S.notna()];print('control margen~S',np.polyfit(e.S,e.m,1),' goles~lam',np.polyfit(n.lam.dropna(),n.g[n.lam.notna()],1))
print('línea rara?',(abs(n.l)>4).sum(),((n.l*4)%1!=0).sum(), 'signo', np.corrcoef(n.l.fillna(0),n.m)[0,1])
# control: ROI a todo
for nom,r in(('1X2 H b365',np.where(n.m>0,n.bH-1,-1)),('AH H b365',ah(n.m,n.l,n.bhH)),('AH A b365',ah(-n.m,-n.l,n.bhA)),('AH H media',ah(n.m,n.l,n.vhH))):
    x=pd.Series(r)[~np.isnan(n.bH if '1X2' in nom else (n.bhH if 'b365' in nom else n.vhH))];print(nom,len(x),round(100*x.mean(),2))
