import gzip,json,glob,re,pickle,pandas as pd
from multiprocessing import Pool
R=re.compile(r'^(First half over/under|Over/under) (\d\.5)( goals)?$',re.I)
def uno(f):
    D={}
    for l in gzip.open(f,'rt'):
        if '"football_match"' not in l and '"dep"' in l[:200]: continue
        try: r=json.loads(l)
        except Exception: continue
        if r.get('t','')>=r.get('inicio',''): continue
        x=dict(ev=r['ev'],n=r['nombre'],ini=r['inicio'],comp=(r.get('comp') or '/////').split('/')[3],t=r['t'],nm=set())
        for m in r.get('merc',[]):
            x['nm'].add(m['n']); z=R.match(m['n'])
            if z:
                k=('h' if z[1].lower().startswith('first') else 'f')+z[2]
                for c in m['c']:
                    s='o' if c['n'].lower().startswith('over') else 'u'; x[k+s]=(c['id'],c.get('back'),c.get('lay'),c.get('vb'))
            if m['n']=='Full-time result': x['r']=[(c.get('back'),c.get('lay')) for c in m['c']]
        if r['ev'] not in D or D[r['ev']]['t']<x['t']: D[r['ev']]=x
    return D
if __name__=='__main__':
    T={}
    with Pool(4) as p:
        for D in p.imap_unordered(uno,sorted(glob.glob('dat/sm/2026*')+glob.glob('dat/sm/2027*'))):
            for k,v in D.items():
                if k not in T or T[k]['t']<v['t']: T[k]=v
    RES={}
    for l in gzip.open('dat/sm/resultados.jsonl.gz','rt'):
        if l.strip(): r=json.loads(l); RES.setdefault(r['ev'],{}).update(r['res'])
    pickle.dump((T,{k:RES[k] for k in T if k in RES}),open('dat/SM.pkl','wb')); print(len(T),'con resultado',sum(k in RES for k in T))
    import collections; c=collections.Counter(); g=collections.Counter(); nn=collections.Counter()
    for k,v in T.items():
        nn.update(v['nm'])
        if 'h0.5o' in v: c[v['comp']]+=1
        for q in v:
            if q[0] in 'hf' and q[1:2].isdigit() and v[q][1]: g[q]+=1
    print(sorted(g.items())); print(len(c),c.most_common(70)); print(min(v['ini'] for v in T.values()),max(v['ini'] for v in T.values())); print([x for x in nn.most_common(60) if 'nder' in x[0]])
