import sys; sys.path.insert(0,'/home/user/ag_datos/ola5/rapidos/prog')
from base import *
d=carga(deps=[x for x in 'american_football_match basketball_match boxing_match cricket_match darts_match handball_match ice_hockey_match rugby_union_match snooker_match tennis_match volleyball_match'.split()],cols='ev dep nombre mid mn cs cn'.split())
u=d.drop_duplicates('cid') if 'cid' in d else d.drop_duplicates(['mid','cs'])
m=u.groupby('mid').agg(ev=('ev','first'),dep=('dep','first'),nom=('nombre','first'),mn=('mn','first'),cs=('cs',lambda s:'|'.join(sorted(set(re.sub(r'\d+([.-]\d+)*','#',x) for x in s))[:4])))
def g(mn,nom):
    a=re.split(r' vs | at | @ ',nom)
    for i,t in enumerate(a): mn=mn.replace(t.strip(),'T')
    for t in a:
        p=t.strip().split(' ')[-1]
        if len(p)>3: mn=mn.replace(p,'T')
    return re.sub(r'[+-]?\d+(\.\d+)?','#',mn)
m['g']=[g(a,b) for a,b in zip(m.mn,m.nom)]
for dep,x in m.groupby('dep'):
    v=x.groupby('g').agg(n=('ev','nunique'),cs=('cs',lambda s:s.value_counts().index[0])).sort_values('n',ascending=False).head(45 if dep in('basketball_match','ice_hockey_match','tennis_match','darts_match','cricket_match') else 14)
    print('##',dep); print('\n'.join(f'{r.n}\t{i[:75]}\t{r.cs[:60]}' for i,r in v.iterrows()))
