# Uso: examen.py <dir con quinteto__*.jsonl.gz> <pkl de líneas> <ncaab|ncaaw> [examen]   (sin «examen» solo enseña entreno y elegir)
import sys,glob,gzip,json,os,numpy as np,pandas as pd
from concurrent.futures import ProcessPoolExecutor
DIR,PK,LIGA=sys.argv[1:4]; EX=len(sys.argv)>4; PESOS=(.15,.20,.25)
def num(x):
    try: return float(x)
    except Exception: return 0.
def temporada(f):
    G=[json.loads(l) for l in gzip.open(f,'rt')]; G=[g for g in G if g.get('fecha') and 'home' in g['eq'] and 'away' in g['eq']]; G.sort(key=lambda g:g['fecha']); H={}; out=[]
    for g in G:
        fila=dict(id=str(g['id'])); lados={}
        for s in('home','away'):
            e=g['eq'][s]; J=e['j']; tit={a[0] for a in J if a[1]}; h=H.setdefault(e['id'],dict(n=0,pts=0.,j={},ult=set())); lados[s]=(e,J,tit,h); fila['tit_'+s]=len(tit)
            nueva=vieja=0.; reb=0
            if h['n']>=6:
                for i,(pj,ti,mi,pt) in h['j'].items():
                    if pj>=.8*h['n'] and ti>=.8*pj and mi/pj>=25 and i not in tit:
                        w=(pt/pj)/(h['pts']/h['n'])
                        if i in h['ult']: nueva+=w
                        else: vieja+=w
            fila['nueva_'+s]=nueva; fila['vieja_'+s]=vieja; fila['n_'+s]=h['n']
        out.append(fila)
        for e,J,tit,h in lados.values():
            jug=[a for a in J if num(a[2])>0 or a[1]]
            if len(jug)<5: continue
            h['n']+=1; h['ult']={a[0] for a in jug}
            for a in jug:
                x=h['j'].setdefault(a[0],[0,0,0.,0.]); x[0]+=1; x[1]+=a[1]; x[2]+=num(a[2]); x[3]+=num(a[3]); h['pts']+=num(a[3])
    return out
if __name__=='__main__':
    with ProcessPoolExecutor(4) as ex: Q=pd.DataFrame([r for l in ex.map(temporada,sorted(glob.glob(f'{DIR}/quinteto__{LIGA}_*.jsonl.gz'))) for r in l]).drop_duplicates('id')
    D=pd.read_pickle(PK); D['id']=D.id.astype(str); D=D.drop_duplicates('id').merge(Q,on='id'); D['fecha']=pd.to_datetime(D.fecha); D=D[(D.tit_home==5)&(D.tit_away==5)&(D.ph+D.pa>=70)]
    D['tem']=np.where(D.fecha.dt.month>=8,D.fecha.dt.year+1,D.fecha.dt.year); D['z']=D.ph-D.pa+D.sp; D['zt']=D.ph+D.pa-D.to; print(LIGA,'partidos con quinteto',len(D),'con hándicap',D.sp.notna().sum(),'con total',D.to.notna().sum(),dict(D[D.sp.notna()].groupby('tem').size()))
    D['f']=np.where(D.tem<=2017,'1 entreno',np.where(D.tem<=2021,'2 elegir','3 examen')) if LIGA=='ncaab' else '3 examen'
    if not EX: D=D[D.f!='3 examen']
    def inf(u): u=u.dropna(); return f'n {len(u):5d} acierta {100*(u>0).sum()/max(1,(u!=0).sum()):.1f}% ROI {100*u.mean():+.1f}% z {u.mean()/(u.std()/len(u)**.5):.2f}' if len(u)>10 else f'n {len(u)}'
    qh=lambda c:D[c].where(D[c].between(1.6,2.3),1.909) if c in D else pd.Series(1.909,D.index); q_h,q_a,q_u=qh('qh'),qh('qa'),qh('qu')
    if D.sp.notna().sum()==0: print('sin hándicap'); 
    for tipo in('nueva','vieja'):
        print('==',tipo,'(control)' if tipo=='vieja' else '')
        for w in PESOS:
            h,a=D[tipo+'_home']>=w,D[tipo+'_away']>=w; otra=(D.nueva_home+D.vieja_home>=.15)&(D.nueva_away+D.vieja_away>=.15)
            u=pd.Series(np.nan,D.index); m=h&~otra; u[m]=np.where(D.z[m]<0,q_a[m]-1,np.where(D.z[m]>0,-1,0)); m2=a&~otra; u[m2]=np.where(D.z[m2]>0,q_h[m2]-1,np.where(D.z[m2]<0,-1,0)); u[D.sp.isna()]=np.nan
            t=pd.Series(np.nan,D.index); m=(h|a)&D.to.notna(); t[m]=np.where(D.zt[m]<0,q_u[m]-1,np.where(D.zt[m]>0,-1,0)); dif=pd.concat([-D.z[h&~otra],D.z[a&~otra]])
            for nom,x in(('contra, hándicap',u),('Menos total',t)):
                print(f'{nom:17s} ≥{w:.0%}',' | '.join(f+' '+inf(x[D.f==f]) for f in sorted(D.f.unique())),'|',' '.join(f'{k}:{100*v.mean():+.0f}({len(v)})' for k,v in x.dropna().groupby(D.tem)) if EX else '')
            print(f'    margen medio a favor de la apuesta {dif.mean():+.2f} puntos · total − línea {D.zt[(h|a)].mean():+.2f}')
