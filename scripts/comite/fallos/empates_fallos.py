"""Picks de empate fallados frente a la biblioteca: ¿alguna estadística (la de la ficha y más) separa los que fallan?
Entreno: picks hasta 2025-07-31 (303). Test a ciegas: desde 2025-08-01 (122). Una regla solo vale si mejora en los dos.
Uso: python3 -I empates_fallos.py <fd parquet> <libro_ciego_empates_lgb.csv> <salida json>"""
import sys, json, numpy as np, pandas as pd
FD, LIB, OUT = sys.argv[1:4]
F = pd.read_parquet(FD, columns=['Div', 'Date', 'HomeTeam', 'AwayTeam', 'FTHG', 'FTAG', 'HTHG', 'HTAG', 'HS', 'AS', 'HST', 'AST', 'HC', 'AC',
                                  'B365H', 'B365D', 'B365A', 'Avg<2.5', 'Avg>2.5', 'B365<2.5', 'B365>2.5', 'AvgAHH', 'AHh'])
F['Date'] = pd.to_datetime(F.Date).dt.normalize(); F = F.sort_values('Date')
G = pd.read_csv(LIB, parse_dates=['fecha'])
G[['loc', 'vis']] = G.partido.str.split(' - ', n=1, expand=True)
G['y'] = (G.resultado == 'ganada').astype(int); G['ret'] = np.where(G.y == 1, G.cuota_b365_apertura - 1, -1.0)

def temporada(d): return pd.Timestamp(d.year if d.month >= 7 else d.year - 1, 7, 1)
rows = []
for g in G.itertuples():
    ini = temporada(g.fecha); past = F[(F.Date < g.fecha)]
    lg = past[(past.Div == g.liga) & (past.Date >= ini)]
    lg3 = past[(past.Div == g.liga) & (past.Date >= ini - pd.DateOffset(years=3)) & (past.Date < ini)]
    def eq(t, lado):
        s = past[((past.HomeTeam == t) | (past.AwayTeam == t)) & (past.Date >= ini)]
        if len(s) < 3: s = past[((past.HomeTeam == t) | (past.AwayTeam == t))].tail(10)
        gf = np.where(s.HomeTeam == t, s.FTHG, s.FTAG); gc = np.where(s.HomeTeam == t, s.FTAG, s.FTHG)
        sot = np.where(s.HomeTeam == t, s.HST, s.AST); sotc = np.where(s.HomeTeam == t, s.AST, s.HST)
        last = s.tail(6); lgf = np.where(last.HomeTeam == t, last.FTHG, last.FTAG); lgc = np.where(last.HomeTeam == t, last.FTAG, last.FTHG)
        return dict(n=len(s), e=float(np.mean(gf == gc)) if len(s) else np.nan, gf=float(np.mean(gf)) if len(s) else np.nan, gc=float(np.mean(gc)) if len(s) else np.nan,
                    sot=float(np.nanmean(sot)) if len(s) else np.nan, sotc=float(np.nanmean(sotc)) if len(s) else np.nan,
                    e6=float(np.mean(lgf == lgc)) if len(last) else np.nan, g6=float(np.mean(lgf + lgc)) if len(last) else np.nan,
                    pts6=float(np.mean(np.where(lgf > lgc, 3, np.where(lgf == lgc, 1, 0)))) if len(last) else np.nan)
    H, A = eq(g.loc, 'casa'), eq(g.vis, 'fuera')
    cc = past[((past.HomeTeam == g.loc) & (past.AwayTeam == g.vis)) | ((past.HomeTeam == g.vis) & (past.AwayTeam == g.loc))].tail(6)
    m = F[(F.Date == g.fecha) & (F.HomeTeam == g.loc) & (F.AwayTeam == g.vis)]
    m = m.iloc[0] if len(m) else None
    u25 = (1 / m['Avg<2.5']) / (1 / m['Avg<2.5'] + 1 / m['Avg>2.5']) if m is not None and m['Avg<2.5'] > 1 else np.nan
    imb = abs(1 / m.B365H - 1 / m.B365A) if m is not None and m.B365H > 1 else np.nan
    rows.append(dict(liga_e=float((lg.FTHG == lg.FTAG).mean()) if len(lg) >= 10 else np.nan, liga_e3=float((lg3.FTHG == lg3.FTAG).mean()) if len(lg3) else np.nan,
                     liga_g=float((lg.FTHG + lg.FTAG).mean()) if len(lg) >= 10 else np.nan,
                     e_eq=np.nanmean([H['e'], A['e']]), e6=np.nanmean([H['e6'], A['e6']]), goles_eq=np.nanmean([H['gf'] + H['gc'], A['gf'] + A['gc']]),
                     g6=np.nanmean([H['g6'], A['g6']]), sot=np.nanmean([H['sot'] + H['sotc'], A['sot'] + A['sotc']]), dif_forma=abs(H['pts6'] - A['pts6']),
                     dif_ataque=abs(H['gf'] - A['gf']), h2h_e=float((cc.FTHG == cc.FTAG).mean()) if len(cc) else np.nan, h2h_n=len(cc),
                     p_menos25=u25, desequilibrio=imb, cuota=g.cuota_b365_apertura, valor=g.valor, p_pred=g.p_pred))
X = pd.concat([G[['fecha', 'liga', 'partido', 'y', 'ret', 'clv_pct']].reset_index(drop=True), pd.DataFrame(rows)], axis=1)
tr, te = X[X.fecha < '2025-08-01'], X[X.fecha >= '2025-08-01']
print(f'picks: entreno {len(tr)} (ROI {tr.ret.mean():+.3f}), test {len(te)} (ROI {te.ret.mean():+.3f})')
print('\nPerdidos vs ganados (todo el periodo): media de cada estadística')
FE = ['liga_e', 'liga_e3', 'liga_g', 'e_eq', 'e6', 'goles_eq', 'g6', 'sot', 'dif_forma', 'dif_ataque', 'h2h_e', 'p_menos25', 'desequilibrio', 'cuota', 'valor', 'clv_pct']
comp = X.groupby('y')[FE].mean().T; comp.columns = ['perdidos', 'ganados']; print(comp.round(3).to_string())
print('\nReglas «quitar el tercio peor» elegidas en entreno y comprobadas a ciegas:')
res = []
for f in FE:
    if f == 'clv_pct': continue   # se conoce después: no sirve como filtro
    for lado in ['bajo', 'alto']:
        q = tr[f].quantile(1 / 3 if lado == 'bajo' else 2 / 3)
        keep = (lambda d: ~(d[f] < q)) if lado == 'bajo' else (lambda d: ~(d[f] > q))
        a, b = tr[keep(tr)], te[keep(te)]
        res.append(dict(regla=f'quitar {f} {"<" if lado == "bajo" else ">"} {q:.3f}', n_tr=len(a), roi_tr=a.ret.mean() - tr.ret.mean(), n_te=len(b), roi_te=b.ret.mean() - te.ret.mean()))
R = pd.DataFrame(res).sort_values('roi_tr', ascending=False)
print(R.head(10).round(3).to_string(index=False))
ok = R[(R.roi_tr > 0.05) & (R.roi_te > 0.05)]
print(f'\nReglas que mejoran > 5 puntos de ROI en entreno Y en test: {len(ok)} de {len(R)}')
# ¿la mejora del entreno predice la del test? (si no, lo que se ve son casualidades)
print(f'Correlación mejora entreno → mejora test: {np.corrcoef(R.roi_tr, R.roi_te)[0, 1]:+.2f}')
json.dump(dict(comparacion=comp.round(4).to_dict(), reglas=R.round(4).to_dict('records'), n_tr=len(tr), n_te=len(te)), open(OUT, 'w'), ensure_ascii=False, indent=1)
