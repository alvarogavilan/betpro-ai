# Uso: femenino.py <dir con nbaest__espn_{ncaaw,wnba}_*.jsonl.gz> <ncaaw.pkl>   · fórmula masculina tal cual (afinada.py + coef.json)
import sys,os,gzip,json,glob,numpy as np,pandas as pd
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','ncaab_arbitros')); import afinada as AF
DIR,PK=sys.argv[1:3]; W=pd.read_pickle(PK); W['id']=W.id.astype(str); W=W.drop_duplicates('id').set_index('id')
def num(x):
    try: return float(x)
    except Exception: return None
def par(s):
    try: return float(str(s).split('-')[1])
    except Exception: return None
def suma(a,b): return None if a is None or b is None else a+b
def linea(r):
    for it in (r.get('core') or [])+(r.get('pc') or []):
        nom=str((it.get('provider') or {}).get('name') or it.get('prov') or '').lower()
        if any(x in nom for x in('live','accuscore','numberfire','teamrankings','consensus')): continue
        to=num(it.get('overUnder')); sp=num(it.get('spread'))
        if to: return to,sp,num(it.get('underOdds')) or -110.
    return None,None,None
def corre(liga,vent,rango):
    P=[]
    for f in sorted(glob.glob(f'{DIR}/nbaest__espn_{liga}_*.jsonl.gz')):
        for l in gzip.open(f,'rt'):
            r=json.loads(l); b=r.get('box') or {}; h,a=b.get('home') or {},b.get('away') or {}; e=r['eq']
            if not r.get('fecha') or 'home' not in e or 'away' not in e: continue
            t=pd.Timestamp(r['fecha']).tz_convert('America/New_York'); to,sp,qu=linea(r)
            if liga=='ncaaw' and r['id'] in W.index and W.at[r['id'],'to']==W.at[r['id'],'to']: w=W.loc[r['id']]; to,sp,q=w['to'],w['sp'],w['qu']
            else: q=None if to is None else (1+100/abs(qu) if qu<0 else 1+qu/100)
            P.append(dict(id=r['id'],d=t.date(),temp=r.get('temp') or t.year,refs=[o['n'] for o in r.get('ofic') or [] if o.get('n')],fta=suma(par(h.get('freeThrowsMade-freeThrowsAttempted')),par(a.get('freeThrowsMade-freeThrowsAttempted'))),fou=suma(num(h.get('fouls')),num(a.get('fouls'))),eq=[e['home']['id'],e['away']['id']],pts=(num(e['home']['pts']) or 0)+(num(e['away']['pts']) or 0),to=to,sp=sp,q=q))
    D=pd.DataFrame(P).drop_duplicates('id').sort_values('d'); print(f'\n== {liga}: {len(D)} partidos, con trío {(D.refs.str.len()>=2).mean():.0%}, con línea {D.to.notna().sum()}'); E=AF.nuevo(); D['p']=np.nan; o={}
    for d,g in D.groupby('d',sort=True):
        for r in g.itertuples():
            if r.to==r.to and r.to is not None and r.sp is not None and r.sp==r.sp:
                x=AF.prediccion(E,r.refs,r.eq,r.to,r.sp,r.temp)
                if x is not None: o[r.id]=x
        AF.dia(E,[dict(refs=r.refs,fta=r.fta,fou=r.fou,eq=r.eq) for r in g.itertuples()],g.temp.iloc[0],d)
    D['p']=D.id.map(o); V=D[D.p.notna()&(D.pts>60)&D.to.astype(float).between(*rango)].copy(); V['to']=V.to.astype(float); V['q']=V.q.astype(float).clip(1.5,2.2); pv=V.p.values; c=np.full(len(V),np.nan)
    for i in range(300,len(V)): c[i]=(pv[max(0,i-vent):i]<=pv[i]).mean()
    V['pc']=c; V['z']=V.pts-V.to; V['u']=np.where(V.z<0,V.q-1,np.where(V.z>0,-1,0)); V['d']=pd.to_datetime(V.d); print('con predicción',len(V),'corr predicción↔(puntos−línea)',round(np.corrcoef(V.p,V.z.clip(-45,45))[0,1],3))
    def inf(x): u=x.u; return f'n {len(u):5d} acierta {100*(u>0).sum()/max(1,(u!=0).sum()):.1f}% ROI {100*u.mean():+.1f}% z {u.mean()/(u.std()/len(u)**.5):.2f}' if len(u)>10 else f'n {len(u)}'
    R=V[V.pc<=.10]; print('  todos los Menos ',inf(V[V.pc.notna()])); print('  REGLA (10 % bajo)',inf(R)); m=R.d<'2023-07-01'; print('  hasta 2023',inf(R[m]),'| desde',inf(R[~m])); print('  por temporada',' '.join(f'{t}:{100*g.u.mean():+.0f}%({len(g)})' for t,g in R.groupby('temp'))); print('  informativo: 5 %',inf(V[V.pc<=.05]),'| 20 %',inf(V[V.pc<=.2]))
    V['qn']=pd.qcut(V.p,5,labels=False); print('  por quintos: puntos − línea',V.groupby('qn').z.mean().round(1).tolist())
corre('ncaaw',3000,(80,190)); corre('wnba',600,(120,210))
