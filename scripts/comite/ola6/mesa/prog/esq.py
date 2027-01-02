import sqlite3,sys
c=sqlite3.connect('file:%s?mode=ro'%sys.argv[1],uri=True)
for n,s in c.execute("select name,sql from sqlite_master where type in('table','view')").fetchall():
    k=c.execute(f'select count(*) from "{n}"').fetchone()[0]; print('\n##',n,k); print(s)
    for r in c.execute(f'select * from "{n}" limit 2'): print('  ',str(r)[:600])
