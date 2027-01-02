import pandas as pd,json,numpy as np
U=pd.read_pickle('/home/user/ag_datos/ola4/auditor/uni.pkl'); G=json.load(open('/home/user/ag_datos/trara/gfs.json'))
U=U[U.hid.notna()&U.La.notna()]; o=[]
for r in U.itertuples():
    g=G.get('p'+str(r.id)) or G.get('u'+str(r.id)) or G.get(str(r.id))
    if not g: continue
    o.append(dict(id=str(r.id),t=r.t.strftime('%Y-%m-%dT%H:%M:00Z'),hid=str(int(float(r.hid))),g=g,dv=None if r.dv!=r.dv else float(r.dv),x=None if r.s_x!=r.s_x else float(r.s_x),nor=None if r.s_nor!=r.s_nor else float(r.s_nor),lat=r.s_lat,lon=r.s_lon,La=float(r.La),au=None if r.au!=r.au else float(r.au),tot=float(r.tot),y=int(r.y),neu=bool(r.neu) if r.neu==r.neu else False,Tf=None if r.s_Tf!=r.s_Tf else float(r.s_Tf)))
json.dump(o,open('sal/uni.json','w')); print(len(o),o[0])
