"""B) Polymarket: operaciones de quien acepta precio → tabla diaria de compra y venta del «Sí» con la forma del motor."""
import gzip,json,glob,pickle,polars as pl; from motor import tipo
DIR='/home/user/ag_datos/recorrido/'; I={}
for l in gzip.open(DIR+'poly/futuros.jsonl.gz','rt'):
    e=json.loads(l)
    for m in e['m']:
        if not m['res'] or m['res'][0] not in(0.,1.) or len(m['lados'])!=2: continue
        I[m['id']]=(e['ev'],tipo(e['dep'],e['t'],[e.get('serie') or '']) if e['dep']=='otros' else {'golf':'golf','tenis':'tenis','f1':'motor','esports':'esports','futbol':'futbol','ncaaf':'universitario','ncaab':'universitario','ufc':'lucha'}.get(e['dep'],'usa') if tipo('',e['t'],[])!='premios' else 'premios',e['fin'],m['res'][0])
D=pl.concat([pl.read_csv(f,separator='\t',has_header=False,new_columns=['t','m','o','x','p','u'],schema_overrides={'column_5':pl.Float64,'column_6':pl.Float64,'p':pl.Float64,'u':pl.Float64},infer_schema_length=0).with_columns(pl.col('t','m').cast(pl.Int64),pl.col('o').cast(pl.Int8),pl.col('p','u').cast(pl.Float64)) for f in glob.glob(DIR+'poly/ops/*.tsv.gz') if len(gzip.open(f).read(10))]).unique()
D=D.filter((pl.col('u')>=2)&pl.col('p').is_between(.001,.999)).with_columns(compra=(pl.col('x')=='B')==(pl.col('o')==0),q=pl.when(pl.col('o')==0).then('p').otherwise(1-pl.col('p')),dia=(pl.col('t')//86400+1)*86400).sort('m','t')
A=D.filter('compra').group_by('m','dia').agg(aH=pl.col('q').max(),aL=pl.col('q').min(),aC=pl.col('q').last(),ua=pl.col('u').sum()); B=D.filter(~pl.col('compra')).group_by('m','dia').agg(bH=pl.col('q').max(),bL=pl.col('q').min(),bC=pl.col('q').last(),ub=pl.col('u').sum())
J=A.join(B,on=['m','dia'],how='full',coalesce=True).sort('m','dia'); print('operaciones',len(D),'filas',len(J)); M=[]
fin={}
for (m,),g in J.group_by(['m'],maintain_order=True):
    if m not in I: continue
    ev,tp,f,res=I[m]; M.append(dict(ev=ev,tipo=tp,fin=f,res=res,d=[[r['dia'],r['bH'],r['bL'],r['bC'],r['aH'],r['aL'],r['aC'],(r['ua'] or 0)+(r['ub'] or 0)] for r in g.iter_rows(named=True)]))
pickle.dump(M,open(DIR+'poly_m.pkl','wb')); print('mercados',len(M))
