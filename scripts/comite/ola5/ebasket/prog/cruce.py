import pickle,collections,numpy as np
for S in('KXEBASKETBALLGAME','KXEFOOTBALLGAME'):
    L=pickle.load(open(f'/home/user/ag_datos/ola5/ebasket/res_{S}.pkl','rb')); P={}; c=collections.Counter(); g=[]; U=collections.Counter()
    for r in L:
        k=frozenset((r['a'],r['b'])); q=P.get(k)
        if q and r['t']-q['t']<12*3600:
            g.append(round((r['t']-q['t'])/3600,1)); mis='mismos equipos' if {(r['a'],r['ea']),(r['b'],r['eb'])}=={(q['a'],q['ea']),(q['b'],q['eb'])} else 'cambiados entre sí' if {r['ea'],r['eb']}=={q['ea'],q['eb']} else 'otros'
            w=r['a'] if r['ga'] else r['b']; wq=q['a'] if q['ga'] else q['b']; c[mis,w==wq]+=1; c['orden',r['a']==q['a']]+=1
        P[k]=r
    print(S,c,'horas entre cruces',np.percentile(g,[5,25,50,75,95]))
    J=collections.defaultdict(collections.Counter); [J[r[s]].update([r['e'+s]]) for r in L for s in 'ab']
    print({k:(len(v),v.most_common(2)) for k,v in list(J.items())[:5]})
