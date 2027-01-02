import sqlite3,sys
c=sqlite3.connect('file:%s?mode=ro'%sys.argv[1],uri=True)
q=lambda s:[print(' ',r) for r in c.execute(s).fetchall()]
q("select bookmaker,market,source,count(*),count(distinct event_key),min(observed_at),max(observed_at) from odds_snapshots group by 1,2,3")
q("select substr(observed_at,1,10),count(*),count(distinct event_key),count(distinct observed_at) from odds_snapshots group by 1")
q("select n,count(*) from (select count(distinct observed_at) n from odds_snapshots group by event_key) group by 1")
q("select snapshot_id,event_key,observed_at,market,selection,line,decimal_odds,raw_json from odds_snapshots order by random() limit 12")
q("select code,count(*) from quality_flags group by 1")
q("select substr(event_time,1,10),count(*),sum(features_json like '%\"entry_bookmaker\": null%') from prediction_records group by 1")
q("select features_json from prediction_records where features_json not like '%\"entry_bookmaker\": null%' limit 5")
