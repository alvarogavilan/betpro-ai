import sys,glob; AB=sys.argv[1:]; sys.argv=['x','nba']; exec(open('/home/user/ag_datos/ola4/noticias/b_basket.py').read().split("if LG in('nba','wnba'):\n    D=")[0])
num2=lambda s:pd.to_numeric(s.astype(str).str.replace('pk','0',case=False),errors='coerce'); L=[]
for f in sorted(glob.glob(R+'sbr/html/sbr_html/nba-odds-*.html')):
    y=int(f.split('odds-')[1][:4]); x=pd.read_html(f)[0].iloc[1:].reset_index(drop=True); x=x[pd.to_numeric(x[0],errors='coerce').notna()].reset_index(drop=True); v=x.iloc[0::2].reset_index(drop=True); h=x.iloc[1::2].reset_index(drop=True); d=pd.to_numeric(v[0]).astype(int); yy=np.where(d>=(1011 if y==2019 else 900),y,y+1); 
    r=dict(t=[f'{p}-{q0//100:02d}-{q0%100:02d}' for p,q0 in zip(yy,d)],an=v[3],hn=h[3],pa=num2(v[8]),ph=num2(h[8]),tem=y+1)
    for nm,c in(('o',9),('c',10)):
        a,b=num2(v[c]),num2(h[c]); r['to'+nm]=np.maximum(a,b).where(np.maximum(a,b)>140); s=np.minimum(a,b); r['sp'+nm]=np.where(a<b,s,-s) # si el número pequeño está en la fila visitante, el visitante es favorito: el local recibe +s
        r['sp'+nm]=np.where((s<40)&(a!=b),r['sp'+nm],np.nan)
    L.append(pd.DataFrame(r))
D=pd.concat(L).reset_index(drop=True)
b=pd.concat([pd.read_parquet(f,columns=['game_id','game_date','team_id','team_location','team_name','home_away','team_score']).drop_duplicates(['game_id','team_id']) for f in glob.glob(R+'ola2_inventor_deportes/sdv/nba_*.parquet')]); b['t']=b.game_date.astype(str).str[:10]; b['k']=(b.team_location.astype(str)+b.team_name.astype(str)).str.replace(' ','').str.lower(); H1=b[b.home_away=='home'].merge(b[b.home_away=='away'],on='game_id',suffixes=('','_a'))
# cruce por fecha y marcador de los dos (único en el día)
H1['team_score']=pd.to_numeric(H1.team_score); H1['team_score_a']=pd.to_numeric(H1.team_score_a); H1=H1.drop_duplicates(['t','team_score','team_score_a'],keep=False)
D=D.merge(H1[['t','team_score','team_score_a','game_id','team_id','team_id_a','k','k_a']],left_on=['t','ph','pa'],right_on=['t','team_score','team_score_a'],how='left'); D=D[D.game_id.notna()].reset_index(drop=True)
bien=[str(n).replace(' ','').lower()[:4] in k or str(n)[:2].lower()==k[:2] for n,k in zip(D.hn,D.k)]; print('cruzados',len(D),'nombre coherente',np.mean(bien).round(4)); D=D[bien].reset_index(drop=True)
D['id']=D.game_id.astype(int).astype(str); D['h']=D.team_id.astype(int).astype(str); D['a']=D.team_id_a.astype(int).astype(str); D['dia']=D.t; D['fase']=np.where(D.tem<=2013,1,np.where(D.tem<=2018,2,3)); D['faseT']=D.fase
print('corr(-sp,margen) salida/cierre',[np.corrcoef(-D[c][D[c].notna()],(D.ph-D.pa)[D[c].notna()])[0,1].round(3) for c in('spo','spc')],D.groupby('tem')[['spo','spc','too']].count().T.to_string())
mn={(g,e):sum(v[0] for v in j.values()) for g,s,t,e,j in P}; U={}; prev={}
for g,s,t,e,j in P:
    U[g,e]=(prev.get((s,e)),pd.Timestamp(t)); r=S[g,e]; prev[s,e]=(pd.Timestamp(t),mn[g,e]>=230,r['B1'] or r['B2'],r['B5'])
def sen(k,l):
    o=[]
    for g,e in zip(D.id,D[l]):
        u,t=U.get((g,e),(None,None)); o.append(bool(u and u[1] and (t-u[0]).days<=10 and (u[2] if k==1 else u[3]>=k)))
    return np.array(o)
def prep(s,o):
    d=D.copy(); m=(d.ph-d.pa+d[s]).values.astype(float); d['uH']=liq(m,np.full(len(d),1.909)); d['uA']=liq(-m,np.full(len(d),1.909)); d['uU']=liq((d[o]-d.ph-d.pa).values.astype(float),np.full(len(d),1.909)); return d
Q0,Q1=prep('spo','too'),prep('spc','toc'); A=[];C=[]
for k,n in((1,'R1 estrella faltó ayer'),(2,'R2 ≥2 faltaron ayer'),(3,'R3 ≥3 faltaron ayer')):
    a,b_=sen(k,'h'),sen(k,'a'); x=junta(Q0,a,b_,n); A.append(x[~x['var'].str.contains('favor')]); x=junta(Q1,a,b_,n+' CIERRE'); C.append(x[~x['var'].str.contains('favor')])
tabla(pd.concat(A),AB); print('--- cierre, informativo'); tabla(pd.concat(C),[x.replace(' contra',' CIERRE contra').replace(' Menos',' CIERRE Menos') for x in AB])
