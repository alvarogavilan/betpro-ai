import sys,pickle; sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/basket_vivo'); from base import *; import comun2h; from comun2h import carga,variables
AB='abrir' in sys.argv; fee=lambda p:.07*p*(1-p); DT='tmp/npz'
def precio(L,q,Y):
    ok=~np.isnan(q).any(1)&(q[:,1]-q[:,0]<=5)&(q[:,1]<99)&(q[:,0]>1)&(abs(q.mean(1)-50)<=15)&~np.isnan(L)
    if not ok.any(): return None
    i=np.flatnonzero(ok)[np.argmin(abs(q[ok].mean(1)-50))]; a,b=q[i,1]/100,1-q[i,0]/100; y=Y[i]
    return y/(a+fee(a))-1,(1-y)/(b+fee(b))-1,L[i],y
def tabla(fo,k): return {r[1]:p for r in pickle.load(open(fo,'rb')) if r[2]==k and r[3]==60 and (p:=precio(*r[5:8]))}
def fase_m(x): return np.where(x<'2026-02-01',1,np.where(x<'2026-08-01',2,np.where(x<'2026-12-15',3,0)))
if __name__=='__main__':
    N=pd.read_pickle('/home/user/ag_datos/ncaab_lineas.pkl'); N['id']=N.id.astype(int); N=N[['id','to','sp']].dropna().drop_duplicates('id')
    X=pd.read_pickle('/home/user/ag_datos/cruces/extra_m.pkl')[['id','trio']]; X['id']=X.id.astype(int); tr=X.drop_duplicates('id').set_index('id').trio
    H=pd.read_pickle('/home/user/ag_datos/basket_vivo/h_m.pkl').drop_duplicates('id').set_index('id'); F0={i:str(x)[:10] for i,x in H.f.items()}; FO=pickle.load(open('tmp/f_mt.pkl','rb')); P={}
    for r in FO:
        if r[3]==60:
            p=precio(*r[5:8]); 
            if p: P.setdefault(r[2],{})[int(r[1])]=p
    for k in (4,8,12,16,20,28):
        U=variables(carga(DT,'m',k),N).query('val').drop_duplicates('id').set_index('id') if k!=4 else None
        d=pd.DataFrame([(i,*p) for i,p in P.get(k,{}).items()],columns=['id','mas','men','L','y']); d['f0']=d.id.map(F0); d['tr']=d.id.map(tr); d['f']=fase_m(d.f0.values.astype(str)); d=d[(d.f>0)&d.tr.notna()]
        fin_=d.id.map(H.ph+H.pa); print(f'\nmin {k}: partidos',len(d),'fases',[int((d.f==z).sum()) for z in(1,2,3)],'control liquidación',((fin_>d.L)==(d.y==1)).mean().round(4),'sin elegir ENT+ELE Más',tx(est(d.mas[d.f<3],d.f0[d.f<3])),'Menos',tx(est(d.men[d.f<3],d.f0[d.f<3])))
        al,ba=d.tr>=1.79,d.tr<=-1.12; R=lambda n,m,u:reg(n,np.where(m,u,np.nan),d.f.values,d.f0.values,abrir=AB)
        if k in(4,8): R(f'A5 min {k} trío alto → Más',al,d.mas); R(f'A6 min {k} trío bajo → Menos',ba,d.men)
        if k!=4:
            d['rit']=d.id.map(U.rit); d['pf']=d.id.map(U.Tpf); e=d.f==1; mr,mf=d.rit[e].median(),d.pf[e].median()
            if k!=20:
                R(f'A1 min {k} trío alto + ritmo alto → Más',al&(d.rit>mr),d.mas); R(f'A2 min {k} trío bajo + ritmo bajo → Menos',ba&(d.rit<mr),d.men)
                if k<20: R(f'A3 min {k} trío alto + faltas altas → Más',al&(d.pf>mf),d.mas); R(f'A4 min {k} trío bajo + faltas bajas → Menos',ba&(d.pf<mf),d.men)
            d.to_pickle(f'tmp/a_{k}.pkl')
    fin()
