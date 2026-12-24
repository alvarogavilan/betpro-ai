"""¿Cuánto añaden otras casas con pago anticipado? Escrito antes de mirar (24/12/2026). Mismas reglas congeladas (2.ª cubierta, comisión 2 %; 3.ª sin cubrir) cambiando solo la cuota de la casa.
 SUPUESTO FUERTE: la casa paga la oferta a su cuota normal de 1X2 (en Betfair puede ser un mercado aparte, con cuota más baja). Columnas football-data: BF = Betfair apuestas, WH = William Hill, BW = bwin.
 Ventana común jul-2024 a mar-2025 (la de WH) y la de BF hasta jun-2025. Por lado se toma la primera vez que cumple y, dentro de ella, la casa con más ventaja. «Si la cuota baja x %» mide el supuesto fuerte.
 Uso: COMISION=.02 python3 -W ignore casas.py <dir espn> <pp.pkl> <sincub.pkl>"""
import os,sys
AQ=os.path.dirname(os.path.abspath(__file__)); s=open(AQ+'/combinada.py').read().replace('os.path.dirname(os.path.abspath(__file__))','AQ',1); s=s[:s.index("if MU:")]; exec(s)
num=lambda c:pd.to_numeric(F[c],errors='coerce') if c in F else pd.Series(np.nan,index=F.index)
def cuota(h,suf,idx,lado): a=num(h+suf+'H').reindex(idx).values; b=num(h+suf+'A').reindex(idx).values; return np.where(np.asarray(lado)=='local',a,b)
def lados(h,q=0.):
    v=[]
    for u,suf,Lz,pp,e in((U1,'',L(P.Lt,et,2),P.pt,'evc'),(U2,'C',L(P.L,ec,2),P.pm,'ev')):
        o=pd.Series(cuota(h,suf,P.partido,P.lado),index=P.index)*(1-q); v.append(cub(sel(o.where(o>1.05),Lz,pp,CM)))
        x=u.copy(); x['O']=cuota(h,suf,x.partido,x.lado)*(1-q); x['ev']=x.O*(x.p+x.pm)-1; x['evc']=x.O*(x.pc+x.pm)-1; x['pn']=x.cobra*x.O-1; v.append(sin(x[x.O>1.05],e))
    return [z.assign(casa=h,orden=i) for i,z in enumerate(v)]
def une(*hs): z=pd.concat([d for h in hs for d in h]); return z.sort_values(['orden','v'],ascending=[True,False]).drop_duplicates(k)
B,BFs,WHs,BWs=lados('B365'),lados('BF'),lados('WH'),lados('BW')
def ln2(t,z):
    m=(z.pn.mean()/z.pn.std()*len(z)**.5) if len(z)>5 else 0; c=z[z.tipo=='cub']; print(f"  {t:34} cubiertas {len(c)/NM:4.0f}/mes (EV {100*c.e.mean():+.1f}%, real {100*c.pn.mean():+.1f}%) · sin cubrir {(len(z)-len(c))/NM:4.0f}/mes (EV cierre {100*z[z.tipo=='sin'].e.mean():+.1f}%, real {100*z[z.tipo=='sin'].pn.mean():+.1f}%)")
for nom,fin,casos in(('jul-2024 a jun-2025','2025-07-01',(('Bet365',(B,)),('Betfair',(BFs,)),('Bet365 + Betfair',(B,BFs)),('Bet365 + Betfair, Betfair −3 %',(B,lados('BF',.03))),('Bet365 + Betfair, Betfair −6 %',(B,lados('BF',.06))))),('jul-2024 a mar-2025','2025-03-15',(('Bet365',(B,)),('Bet365 + Betfair + W. Hill + bwin',(B,BFs,WHs,BWs))))):
    NM=(pd.Timestamp(fin)-pd.Timestamp('2024-07-25')).days/30.4; print(f'\n### {nom} ({NM:.0f} meses) · comisión {CM:.0%}')
    for t,h in casos:
        z=une(*h); z=z[(z.fecha>='2024-07-01')&(z.fecha<fin)]; ln2(t,z)
        for K in(1000,3000,5000): print(f'      {K} €:',corre(z,K,.75,.25)[:175])
