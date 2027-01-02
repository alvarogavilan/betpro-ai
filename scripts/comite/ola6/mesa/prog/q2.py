import json,glob,sys,collections as C
b=sys.argv[1]
# flashscore
T=C.Counter();n=0
for f in sorted(glob.glob(b+'/gmalbert_table-tennis/data/flashscore/*/matches.json')):
    d=json.load(open(f))
    for m in d['matches']:
        if '2026-09-28'<=m['time'][:10]<='2026-10-28': T[(m['tournament'])]+=1;n+=1
print('flash',n);[print(' ',k,v) for k,v in T.most_common(40)]
def esq(o,p='',d=0):
    if d>4: return
    if isinstance(o,dict):
        print('  '*d,p,'dict',len(o),list(o)[:12]); 
        for k in list(o)[:3]: esq(o[k],str(k),d+1)
    elif isinstance(o,list):
        print('  '*d,p,'list',len(o)); 
        if o: esq(o[0],'[0]',d+1)
    else: print('  '*d,p,repr(o)[:100])
for f in ['ztee71638-bot_Table_Tennis_Sim/site/data/datasportsapi_player_records.json','zlbrown423-afk_tt_elite_scraper/fetcher/output/fetched.json','josephas02_setka-cup-predictor/setka_dataset_predictivo_20260923_213358.json','ahartness_table-tennis-bet-analyzer/data/all_plays.json']:
    print('\n#',f); esq(json.load(open(b+'/'+f)))
