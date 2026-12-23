"""Resultados por (partido, quien, tipo). res.py liga ficheros -> res_<liga>.pkl (dict) y part_<liga>.csv (partidos)"""
import sys,gzip,json,pickle,csv,re
liga=sys.argv[1]; dep=liga[:3]
R={}; J=[]; P=[]
def f(x):
    try: return float(x)
    except: return None
for fn in sys.argv[2:]:
  for l in gzip.open(fn,'rt'):
    r=json.loads(l); e=r['e']; lab={}
    for b in r['box']:
        if b[0]=='#': lab[b[1]]=b[2]
    h=next(c for c in r['cab'] if c[0]=='home'); a=next(c for c in r['cab'] if c[0]=='away')
    J.append([e,r['t'],r['temp'],h[1],a[1],h[2],a[2],h[3],a[3],r['per'],json.dumps(h[4]),json.dumps(a[4]),(r['sede'] or [0,0,0])[1],(r['sede'] or [0,0,0])[2]])
    rec={}
    for b in r['box']:
        if b[0]=='#' or not b[2] or not b[7]: continue
        s=dict(zip(lab.get(b[1]) or [],b[7])); rec.setdefault((b[2],b[0],b[3],b[4]),{})[b[1]]=(s,b[5],b[6])
    for (i,tm,nm,pos),d in rec.items():
        o={}
        if dep in('nfl','ncf'):
            pa=d.get('passing',({},))[0]; ru=d.get('rushing',({},))[0]; re_=d.get('receiving',({},))[0]; de=d.get('defensive',({},))[0]; ki=d.get('kicking',({},))[0]; it=d.get('interceptions',({},))[0]
            c,at=(pa.get('C/ATT') or '0/0').split('/')
            py,ry,wy=[f(x.get('YDS')) or 0 for x in(pa,ru,re_)]
            o={'Total Passing Yards':py,'Total Pass Completions':f(c),'Total Passing Attempts':f(at),'Total Passing Touchdowns':f(pa.get('TD')) or 0,'Total Passing Interceptions':f(pa.get('INT')) or 0,'To throw an interception':f(pa.get('INT')) or 0,
               'Total Rushing Yards':ry,'Total Carries':f(ru.get('CAR')) or 0,'Longest Rush':f(ru.get('LONG')) or 0,'Total Receiving Yards':wy,'Total Receptions':f(re_.get('REC')) or 0,'Longest Reception':f(re_.get('LONG')) or 0,
               'Total Rushing Plus Receiving Yards':ry+wy,'Total Passing Plus Rushing Yards':py+ry,'TGT':f(re_.get('TGTS')) or 0,
               'Total Tackles Plus Assists':f(de.get('TOT')) or 0,'Total Tackles':f(de.get('SOLO')) or 0,'Total Sacks':f(de.get('SACKS')) or 0,'Total Defensive Interceptions':f(it.get('INT')) or 0,
               'Total Kicking Points':f(ki.get('PTS')) or 0,'Total Field Goals Made':f((ki.get('FG') or '0/0').split('/')[0]),'Total Extra Points Made':f((ki.get('XP') or '0/0').split('/')[0]),
               'TDanota':(f(ru.get('TD')) or 0)+(f(re_.get('TD')) or 0)}
        elif dep=='mlb':
            ba=d.get('batting'); pi=d.get('pitching')
            if ba:
                s=ba[0]; H,Ru,Bi,K,BB,HR,AB=[f(s.get(k)) or 0 for k in('H','R','RBI','K','BB','HR','AB')]
                o.update({'Total Hits':H,'Total Runs Scored':Ru,'Total RBIs':Bi,'Total Hits + Runs + RBIs':H+Ru+Bi,'Total Walks (Batter)':BB,'Total Home Runs Hit':HR,'Kb':K,'AB':AB,'orden':ba[2],'tit':ba[1]})
            if pi:
                s=pi[0]; ip=(s.get('IP') or '0.0').split('.'); 
                o.update({'Total Outs Recorded':int(ip[0])*3+int((ip+['0'])[1]),'Total Strikeouts':f(s.get('K')),'Total Hits Allowed':f(s.get('H')),'Earned Runs Allowed':f(s.get('ER')),'Total Walks Allowed':f(s.get('BB')),'ptit':pi[1]})
        elif dep=='nhl':
            for g,x in d.items():
                s=x[0]
                if 'SV' in s: o.update({'Total Saves':f(s['SV']),'SAg':f(s.get('SA')),'toi':s.get('TOI')})
                else:
                    G,A,S=[f(s.get(k)) or 0 for k in('G','A','S')]
                    o.update({'Total Goals':G,'Total Assists':A,'Total Points':G+A,'Total Shots on Goal':f(s.get('S') or s.get('SOG')) or 0,'Total Blocked Shots':f(s.get('BS')) or 0,'Total Hits':f(s.get('HT')) or 0,'Total Power Play Points':(f(s.get('PPG')) or 0)+(f(s.get('PPA')) or 0) if 'PPG' in s else None,'toi':s.get('TOI'),'_l':list(s) if len(P)<1 else None})
        for k,v in o.items():
            if v is not None: R[(e,i,k)]=v
        P.append([e,r['t'],i,tm,nm,pos]+[o.get(k) for k in ()])
    try:
        H,A=[float(x or 0) for x in h[4]],[float(x or 0) for x in a[4]]
        hs,as_=float(h[3]),float(a[3])
    except Exception: continue
    for c,v in((h,hs),(a,as_)):
        for k in('Team Total Points','Team Total Runs','Team Total Goals'): R[(e,'e'+c[1],k)]=v
    R[(e,'','Total')]=hs+as_
    if dep in('nfl','ncf') and len(H)>=4:
        R[(e,'','1st Half Total')]=H[0]+H[1]+A[0]+A[1]
        for q,n in enumerate(('1st','2nd','3rd')): R[(e,'',n+' Quarter Total')]=H[q]+A[q]
        for c,x in((h,H),(a,A)): R[(e,'e'+c[1],'Team 1st Half Total Points')]=x[0]+x[1]
    if dep=='nhl' and len(H)>=3:
        for q,n in enumerate(('1st','2nd','3rd')): R[(e,'',n+' Period Total Goals')]=H[q]+A[q]
        for c,x in((h,H),(a,A)): R[(e,'e'+c[1],'Team Total Goals (Excl OT)')]=sum(x[:3])
    if dep=='mlb' and len(H)>=5 and len(A)>=5:
        R[(e,'','1st 5 Innings Total Runs')]=sum(H[:5])+sum(A[:5]); R[(e,'','F5dif')]=sum(H[:5])-sum(A[:5]); R[(e,'','I1')]=H[0]+A[0]
pickle.dump(R,open(f'res_{liga}.pkl','wb'))
w=csv.writer(open(f'part_{liga}.csv','w')); w.writerow('e,t,temp,h,a,hn,an,hs,as_,per,hl,al,sede,techo'.split(',')); w.writerows(J)
zz=gzip.open(f'jug_{liga}.csv.gz','wt'); w=csv.writer(zz); w.writerow('e,t,quien,eq,nombre,pos'.split(',')); w.writerows(P)
zz.close(); print(liga,len(J),len(P),len(R))
