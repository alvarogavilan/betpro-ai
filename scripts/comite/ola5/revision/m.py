import pandas as pd
d=pd.read_parquet('dl/hoop/mbb_2027.parquet'); print(d.shape,[c for c in d.columns if 'score' in c or 'status' in c or c in('id','game_id','date','neutral_site','venue_full_name')]); print(d.date.max())
