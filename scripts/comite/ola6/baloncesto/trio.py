# variables del trío por partido (regla de árbitros, sin reajustar). Uso: trio.py <espn> <ncaab.pkl> <nada> <salida>
import sys,io,contextlib
f='/home/user/betpro-ai/scripts/comite/ncaab_arbitros/afinado.py'; G={'__name__':'x','__file__':f}; exec(compile(open(f).read(),'af','exec'),G)
import pandas as pd; A,B=G['A'],G['B']; F=G['F']; V=pd.concat([A.assign(parte='aj'),B.assign(parte='ex')])[['id','fecha','temp','parte','p']+F].rename(columns={'p':'trio2'}); V['id']=V.id.astype(int); V.to_pickle(sys.argv[4]); print(len(V),G['up'])
