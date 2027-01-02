import duckdb
c=duckdb.connect(); c.execute("set memory_limit='1GB';set threads=1"); P="'/home/user/ag_datos/ola5/ebasket/pdata/r.parquet'"
print(c.execute(f"""with x as (select event_id,count(*) k,max(case when lower(market_title) like 'tie%' or lower(market_title) like 'draw%' then result end) tie,count(*) filter (result='yes') g,min(regexp_extract(event_id,'-26([A-Z]{{3}}\\d\\d)',1)) d from {P} where market_id like 'KXESOCCERGAME-%' group by 1) select count(*),count(*) filter (k=3),count(*) filter (g=1 and tie is not null),avg((tie='yes')::int) filter (g=1),count(distinct d) from x""").fetchall())
print(c.execute(f"select market_title,count(*) from {P} where market_id like 'KXESOCCERGAME-%' group by 1 order by 2 desc limit 3").fetchall())
