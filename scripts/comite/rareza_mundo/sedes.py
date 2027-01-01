"""Coordenadas de cada partido de fútbol de base.pkl. Uso: sedes.py <base.pkl> <cities500.json (GeoNames, paquete geonamescache)> <salida.pkl>
Ciudad de la sede que da ESPN, buscada SOLO dentro del país de la liga; en torneos internacionales, el país de esa misma sede o del equipo en su liga.
Comprobación: distancia entre la ciudad de la sede y la ciudad habitual del local."""
import sys,json,re,unicodedata,numpy as np,pandas as pd
C2=dict(arg='AR',aus='AU',aut='AT',bel='BE',bol='BO',bra='BR',chi='CL',chn='CN',col='CO',crc='CR',den='DK',ecu='EC',eng='GB',esp='ES',fra='FR',ger='DE',gre='GR',gua='GT',hon='HN',ind='IN',irl='IE',ita='IT',jpn='JP',ksa='SA',mex='MX',ned='NL',nor='NO',par='PY',per='PE',por='PT',rsa='ZA',rus='RU',sco='GB',slv='SV',sui='CH',swe='SE',tur='TR',uru='UY',usa='US',ven='VE')
MULTI={'usa':['US','CA'],'eng':['GB'],'fra':['FR','MC'],'aus':['AU','NZ'],'sui':['CH','LI'],'irl':['IE','GB']}
def n(s):
    s=unicodedata.normalize('NFKD',str(s).lower().replace('ø','o').replace('ł','l').replace('ß','ss').replace('æ','ae').replace('đ','d').replace('ı','i')); s=''.join(c for c in s if not unicodedata.combining(c)); return re.sub(r'[^a-z0-9]+',' ',s).strip()
b=pd.read_pickle(sys.argv[1]); s=b[(b.dep=='soccer')&(b.t>='2021-04-01')][['id','liga','t','h','a','hn','an','ven','ciu']].copy()
G=json.load(open(sys.argv[2])); I={}
for g in G.values():
    for q in {n(g['name'])}|{n(x) for x in g.get('alternatenames',[]) if x}:
        if q: I.setdefault((g['countrycode'],q),[]).append((g['population'],n(g['name'])==q,g['latitude'],g['longitude'],g['name'],g.get('admin1code')))
MANO={('SA','king fahd international stadium'):(24.79,46.84),('CR','estadio nacional de costa rica'):(9.94,-84.11),('GT','estadio cementos progreso'):(14.65,-90.49),('HN','estadio nacional chelato ucles'):(14.10,-87.20),('ES','villarreal'):(39.94,-.10),('GB','falmer'):(50.86,-.08),('US','toyota stadium'):(33.15,-96.84),('PE','san martin de porres'):(-12.03,-77.05),('CL','el salvador'):(-26.25,-69.63),('GB','forest green'):(51.70,-2.24),('VE','carabobo'):(10.17,-68.0),('CL','estadio la portada'):(-29.91,-71.25),('PY','itagua'):(-25.39,-57.35),('SA','al rass'):(25.87,43.50),('AR','temperley pcia de buenos aires'):(-34.77,-58.40),('SE','halmstads'):(56.67,12.86),('GR','panserraikos'):(41.09,23.55),('GB','dingwell'):(57.60,-4.43),('GB','northfleet'):(51.44,.32),('JP','shonan'):(35.33,139.35),('BR','ilha do governador'):(-22.80,-43.20),('AR','vicente lopez'):(-34.53,-58.48),('PY','villeta'):(-25.51,-57.56),('PY','luque'):(-25.27,-57.49),('DK','risskov'):(56.19,10.23),('PT','vila das aves'):(41.37,-8.41),('AR','villa lynch'):(-34.59,-58.53),('JP','shimzu'):(35.02,138.49),('ES','encamp'):(42.53,1.58),('PT','alverca do ribatejo'):(38.90,-9.04),('NO','aalesunds'):(62.47,6.15),('ES','andorra la vieja'):(42.51,1.52),('BR','ljui'):(-28.39,-53.91),('AR','esteban echeverria'):(-34.82,-58.47),
 ('US','montreal'):(45.56,-73.55),('US','toronto'):(43.63,-79.42),('US','vancouver'):(49.28,-123.11),('BR','novo horizonte'):(-21.47,-49.22),('JP','kashima shi'):(35.99,140.64),('JP','kashima'):(35.99,140.64),('US','evanston'):(42.05,-87.69),('US','somerton'):None,('UY','timon'):None,('MX','tamaulipas'):None,('MX','ciudad hidalgo'):None,('MX','texas'):None,('BR','morada nova'):None,('PE','humay'):None,('MX','gustavo adolfo madero'):(19.48,-99.11),('FR','boulogne billancourt'):None,('GB','burton upon trent'):(52.80,-1.64),('AU','new south wales'):None,('BR','goianna'):(-16.68,-49.25),('BR','goiana'):(-16.68,-49.25)}
EST={'texas':'TX','california':'CA','florida':'FL','new york':'NY','new jersey':'NJ','pennsylvania':'PA','massachusetts':'MA','colorado':'CO','missouri':'MO','kansas':'KS','north carolina':'NC','south carolina':'SC','georgia':'GA','ohio':'OH','oregon':'OR','washington':'WA','utah':'UT','minnesota':'MN','tennessee':'TN','illinois':'IL','district of columbia':'DC','michigan':'MI','wisconsin':'WI','indiana':'IN','kentucky':'KY','alabama':'AL','louisiana':'LA','oklahoma':'OK','new mexico':'NM','arizona':'AZ','nevada':'NV','virginia':'VA','maryland':'MD','connecticut':'CT','rhode island':'RI','nebraska':'NE','arkansas':'AR','idaho':'ID','maine':'ME','iowa':'IA','delaware':'DE'}
def busca(p,c):
    """dentro del país: exacto por nombre con más población; si hay dos muy lejos y parecidas, ambiguo"""
    r=[x.strip() for x in str(c).split(',')]; est=EST.get(n(r[-1])) if len(r)>1 else None
    for x in [r[0]]+[y.strip() for y in re.split(r'[()/]',r[0]) if y.strip()]+(r[1:] if p!='US' else []):
        q=n(x)
        if (p,q) in MANO: v=MANO[p,q]; return v and (*v,x,1)
        L=I.get((p,q),[]) 
        if p=='US' and est: L=[g for g in L if g[5]==est]
        if not L and q.startswith('ciudad de '): L=I.get((p,q[10:]),[])
        if L:
            L=sorted(L,key=lambda g:(-g[0])); a=L[0]; amb=any(abs(g[2]-a[2])+abs(g[3]-a[3])>1 and g[0]>.25*a[0] for g in L[1:])
            return (a[2],a[3],a[4],0 if amb else 1)
s['pl']=s.liga.str.split('.').str[0]; nac=s.pl.isin(C2)
R={}
for p,c in s[nac&s.ciu.notna()][['pl','ciu']].drop_duplicates().itertuples(index=False):
    for q in MULTI.get(p,[C2[p]]):
        v=busca(q,c)
        if v: R[p,c]=(*v,q); break
s['g']=[R.get((p,c)) for p,c in zip(s.pl,s.ciu)]
# país del equipo y de la sede por su liga nacional
eq=s[nac&s.g.notna()]; pe=eq.groupby('h').pl.agg(lambda x:x.mode()[0]).to_dict(); vd=eq.dropna(subset=['ven']).drop_duplicates('ven').set_index('ven').g.to_dict()
def inter(v,c,h):
    if v in vd: return vd[v]
    if h in pe and isinstance(c,str):
        for q in MULTI.get(pe[h],[C2[pe[h]]]):
            r=busca(q,c)
            if r: return (*r,q)
    if isinstance(c,str):   # torneo internacional: nombre único y grande en todo el mundo
        q=n(c.split(',')[0]); L=[(g,p) for p in PA for g in I.get((p,q),[]) if g[0]>=50000]
        if L:
            L.sort(key=lambda z:-z[0][0]); a=L[0]
            if all(g[0]<.1*a[0][0] or abs(g[2]-a[0][2])+abs(g[3]-a[0][3])<1 for g,p in L[1:]): return (a[0][2],a[0][3],a[0][4],1,a[1])
PA=sorted({k[0] for k in I}); m=s.g.isna(); s.loc[m,'g']=pd.Series([inter(v,c,h) for v,c,h in zip(s.ven[m],s.ciu[m],s.h[m])],index=s.index[m],dtype=object)
for i,k in enumerate(('lat','lon','ciudad','ok','cc')): s[k]=[x[i] if isinstance(x,tuple) else None for x in s.g]
# ciudades mal puestas por ESPN, vistas al cruzar con futbol_tiempo/sedes.json y leer la lista equipo=ciudad (equipo, ciudad dada) → sitio bueno
MAL={('Aldosivi','Buenos Aires'):(-38,-57.55),('Alvarado (Mar del Plata)','Buenos Aires'):(-38,-57.55),('Colón (Santa Fe)','Rosario'):(-31.63,-60.7),('Unión (Santa Fe)','Rosario'):(-31.63,-60.7),('Agropecuario','Buenos Aires'):(-35.62,-61.37),('Ciudad de Bolívar','Junín'):(-36.23,-61.11),('Estudiantes (Buenos Aires)','Daireaux'):(-34.61,-58.56),('Sportivo Italiano','Cañada de Gómez'):(-34.65,-58.5),('Independiente Petrolero','Cochabamba'):(-19.05,-65.26),('Universitario de Sucre','Cochabamba'):(-19.05,-65.26),('Guarani','São Paulo'):(-22.91,-47.06),('Ponte Preta','Ponte Preta'):(-22.91,-47.06),('Copiapó','Coquimbo'):(None,None),('Herediano','Santa Barbara'):(10.04,-84.16),('Barcelona SC','Quito'):(-2.19,-79.93),('Emelec','Quito'):(-2.19,-79.93),('Guayaquil City FC','Quito'):(-2.19,-79.93),('Dorking Wanderers','Edinburgh'):(51.23,-.33),('Crystal Palace','Sutton Coldfield'):(51.36,-.19),('FC Badalona','Girona'):(41.45,2.24),('Cádiz','La Línea de la Concepción'):(36.5,-6.27),('Borussia Dortmund','Aue'):(51.49,7.45),('SSV Jahn Regensburg','Göttingen'):(49,12.1),('Troyes','Paris'):(48.3,4.08),('Kalamata','Athens'):(37.04,22.11),('Al Tai','Abha'):(27.52,41.7),('IK Start','Kristiansund'):(58.15,8),('Jong AZ','The Hague'):(52.5,4.87),('Ayacucho FC','Huánuco'):(-13.16,-74.22),('UTC','Cajabamba'):(-7.16,-78.51),('Monterrey','Gustavo Adolfo Madero'):(25.67,-100.24),('Alanyaspor','Antalya'):(36.54,32)}
for (h,c),(la,lo) in MAL.items(): m=(s.hn==h)&(s.ciudad==c); print(h,c,m.sum(),end='; '); s.loc[m,['lat','lon']]=la,lo
print()
# casa habitual de cada equipo = sede más repetida (como local, con sede)
hh=s[s.lat.notna()].groupby('h')[['lat','lon']].agg(lambda x:x.mode()[0]); nh=s[s.lat.notna()].groupby('h').size(); hh=hh[nh>=5]
for w in 'ha':
    s[w+'la']=s[w].map(hh.lat); s[w+'lo']=s[w].map(hh.lon)
r=np.pi/180; s['dcasa']=12742*np.arcsin(np.sqrt(np.sin((s.lat-s.hla)*r/2)**2+np.cos(s.lat*r)*np.cos(s.hla*r)*np.sin((s.lon-s.hlo)*r/2)**2))
print(len(s),'con coord',s.lat.notna().sum(),'ambiguas',(s.ok==0).sum()); f=s[s.lat.isna()&nac]; print('sin coord por liga',f.liga.value_counts().head(12).to_dict()); print(f.ciu.value_counts().head(70).to_dict())
x=s[(s.ok==0)]; print('ambiguas',x.groupby(['cc','ciudad']).size().sort_values(ascending=False).head(50).to_dict())
y=s[nac&(s.dcasa>150)&~s.liga.str.contains('cup|copa|fa$|trophy|pokal|coup|open|cis')]; print('lejos de casa >150 km en liga',len(y)); print(y.groupby(['liga','hn','ciudad']).size().sort_values(ascending=False).head(40).to_dict())
s.drop(columns='g').to_pickle(sys.argv[3])
