import duckdb
c=duckdb.connect(); c.execute("set memory_limit='1GB';set threads=1")
P="'/home/user/ag_datos/ola5/ebasket/pdata/r.parquet'"
print(c.execute(f"select regexp_extract(market_id,'^(KX[A-Z0-9]+)',1) s,count(*) n,min(market_closed_at),max(market_closed_at),any_value(event_title),any_value(market_title) from {P} where source='kalshi' and regexp_matches(lower(market_id||event_title||market_title),'ebask|esoccer|ehock|efoot|etenn|nba ?2k|valhalla|valkyrie|cyber live|h2h gg|ebaseb|ecrick') group by 1 order by 2 desc limit 40").fetchall())
print(c.execute(f"select source,count(*),any_value(event_title),min(market_closed_at),max(market_closed_at) from {P} where regexp_matches(lower(event_title||market_title),'ebask|esoccer|ehock|nba ?2k|valhalla|valkyrie') group by 1").fetchall())
r=c.execute(f"select * from {P} where market_id like 'KXEBASKETBALLGAME%' limit 2").fetchdf(); print(r.T.to_string())
