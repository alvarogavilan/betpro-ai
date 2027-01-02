import datetime as D
p=lambda s:D.datetime.fromisoformat(s.replace('Z','+00:00'))
for w,a,b in (('directo-futbol',0,24),('ncaab-arbitros-papel',16,6)):
    R=[]
    for l in open(f'runs/{w}.tsv'):
        x=l.rstrip('\n').split('\t'); s,e=p(x[5]),p(x[6])
        if x[2]!='completed': e=D.datetime(2027,1,1,23,48,tzinfo=D.UTC)
        if x[3]=='cancelled' and w!='x':
            # en cola (no llegó a correr) si otra corría; se cuentan solo las que solapan poco
            pass
        R.append((s,e,x[1],x[3]))
    R.sort(); fin=R[0][0]; tot=0
    print(w)
    for s,e,ev,c in R:
        if s>fin and (s-fin).total_seconds()>600:
            h=fin.hour; print('  hueco',fin.strftime('%d %H:%M'),'→',s.strftime('%d %H:%M'),round((s-fin).total_seconds()/3600,1),'h')
        fin=max(fin,e)
