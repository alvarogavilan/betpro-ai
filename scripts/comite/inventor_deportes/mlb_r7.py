import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('mlb_hitos.py').read())
s2=p[p.gs==1].copy(); q=s2.groupby(['y','id']); s2['n']=q.cumcount(); s2=s2[s2.n>=5]
for tipo in('Total Strikeouts','Total Outs Recorded'):
    for n,m in(('últimos 5',s2.rest<=4),('6-15 antes',s2.rest.between(5,14)),('resto',s2.rest>14)):
        print('R7',tipo,n,'Menos |',' | '.join(f'{y}: '+cuota(s2[m&(s2.y==y)],tipo,'u') for y in(2024,2025,2026)),'| junto',cuota(s2[m],tipo,'u'))
