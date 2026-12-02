"""Hipótesis simples de forma/jornada/fase a cuota Bet365 de cierre (apuesta plana).
Descubrimiento: temporadas 2020-21..2024-25 (fecha < 2025-07-01), ROI por temporada.
Criterio fijado ANTES de mirar la prueba ciega: ROI>0 en descubrimiento, z>=2 y >=4 de 5 temporadas en verde.
Prueba ciega: 2025-07-01..2026-11-30. Uso: python3 patrones.py datos.pkl salida.json"""
import sys, json
import numpy as np, pandas as pd
from comun import *
D = cargar(sys.argv[1]); OUT = sys.argv[2]
D = D[~D.warm & D.oH.notna() & D.l_mj.notna()].copy()
D = D[D.main | (D.fecha >= "2025-07-01")]   # ligas 'new' sin Bet365 antes de 2025: solo cuentan en la prueba ciega
D["temp"] = np.where(D.fecha.dt.month >= 7, D.fecha.dt.year, D.fecha.dt.year - 1)
# 'equipo en racha' a favor del local o visitante -> apuesta sobre ese equipo (cuota de su victoria)
H = []  # (nombre, máscara, resultado, cuota)
out_cols = {"H": ("yH", "oH"), "D": ("yD", "oD"), "A": ("yA", "oA"), "O": ("yO", "oO"), "U": ("yU", "oU")}
fases = {"J1-3": D.jornada <= 3, "fase<15%": D.fase < 0.15, "fase 15-50%": (D.fase >= 0.15) & (D.fase < 0.5),
         "fase 50-85%": (D.fase >= 0.5) & (D.fase < 0.85), "fase>=85%": D.fase >= 0.85, "fase>=95% (últimas jornadas)": D.fase >= 0.95}
for fn, m in fases.items():
    for k, (y, o) in out_cols.items(): H.append((f"{fn} -> {k}", m, y, o))
fin = D.fase >= 0.75
H.append(("final: local sin objetivo vs visitante en lucha (desc/título) -> A", fin & (D.l_sin_objetivo == 1) & ((D.v_lucha_desc == 1) | (D.v_lucha_titulo == 1)), "yA", "oA"))
H.append(("final: visitante sin objetivo vs local en lucha -> H", fin & (D.v_sin_objetivo == 1) & ((D.l_lucha_desc == 1) | (D.l_lucha_titulo == 1)), "yH", "oH"))
H.append(("final: ambos sin objetivo -> O", fin & (D.l_sin_objetivo == 1) & (D.v_sin_objetivo == 1), "yO", "oO"))
H.append(("final: ambos sin objetivo -> D", fin & (D.l_sin_objetivo == 1) & (D.v_sin_objetivo == 1), "yD", "oD"))
H.append(("final: ambos en lucha por descenso -> D", fin & (D.l_lucha_desc == 1) & (D.v_lucha_desc == 1), "yD", "oD"))
H.append(("final: ambos en lucha por descenso -> U", fin & (D.l_lucha_desc == 1) & (D.v_lucha_desc == 1), "yU", "oU"))
H.append(("local racha >=5 victorias -> H", D.l_st_win >= 5, "yH", "oH"))
H.append(("local racha >=5 victorias -> contra (A)", D.l_st_win >= 5, "yA", "oA"))
H.append(("visitante racha >=5 victorias -> A", D.v_st_win >= 5, "yA", "oA"))
H.append(("visitante racha >=5 victorias -> contra (H)", D.v_st_win >= 5, "yH", "oH"))
H.append(("local racha >=5 derrotas -> H", D.l_st_loss >= 5, "yH", "oH"))
H.append(("visitante racha >=5 derrotas -> A", D.v_st_loss >= 5, "yA", "oA"))
H.append(("local >=8 sin ganar -> H", D.l_st_winless >= 8, "yH", "oH"))
H.append(("visitante invicto >=10 -> H (contra)", D.v_st_unb >= 10, "yH", "oH"))
H.append(("ambos >=4 seguidos con over -> O", (D.l_st_o25 >= 4) & (D.v_st_o25 >= 4), "yO", "oO"))
H.append(("ambos >=4 seguidos con over -> U", (D.l_st_o25 >= 4) & (D.v_st_o25 >= 4), "yU", "oU"))
H.append(("ambos >=4 seguidos con under -> O", (D.l_st_u25 >= 4) & (D.v_st_u25 >= 4), "yO", "oO"))
H.append(("ambos >=2 empates seguidos -> D", (D.l_st_draw >= 2) & (D.v_st_draw >= 2), "yD", "oD"))
H.append(("ascendido local inicio (fase<25%) -> H", (D.l_ascendido == 1) & (D.fase < 0.25), "yH", "oH"))
H.append(("ascendido visitante inicio (fase<25%) -> A", (D.v_ascendido == 1) & (D.fase < 0.25), "yA", "oA"))
H.append(("descendido (de categoría superior) local inicio -> H", (D.l_descendido == 1) & (D.fase < 0.25), "yH", "oH"))
H.append(("local +3 días de descanso y visitante <=4 -> H", (D.l_desc - D.v_desc >= 3) & (D.v_desc <= 4), "yH", "oH"))
H.append(("visitante +3 días de descanso y local <=4 -> A", (D.v_desc - D.l_desc >= 3) & (D.l_desc <= 4), "yA", "oA"))
H.append(("local congestionado (>=4 en 14 días) -> contra (A)", D.l_c14 >= 4, "yA", "oA"))
ov = (D.l_mj >= 8) & (D.l_prev_pts.notna())
H.append(("local sobre-rinde (ppg actual >= anterior+0.5, >=8 PJ) -> contra (A)", ov & (D.l_tem_pts - D.l_prev_pts >= 0.5), "yA", "oA"))
H.append(("local infra-rinde (ppg actual <= anterior-0.5) -> H", ov & (D.l_tem_pts - D.l_prev_pts <= -0.5), "yH", "oH"))
ovv = (D.v_mj >= 8) & (D.v_prev_pts.notna())
H.append(("visitante sobre-rinde -> contra (H)", ovv & (D.v_tem_pts - D.v_prev_pts >= 0.5), "yH", "oH"))
H.append(("visitante infra-rinde -> A", ovv & (D.v_tem_pts - D.v_prev_pts <= -0.5), "yA", "oA"))
# espejos añadidos a posteriori (tras ver que apostar CONTRA el sobre-rendimiento pierde mucho) -> marcados como post-hoc
H.append(("[post-hoc] local sobre-rinde -> H", ov & (D.l_tem_pts - D.l_prev_pts >= 0.5), "yH", "oH"))
H.append(("[post-hoc] visitante sobre-rinde -> A", ovv & (D.v_tem_pts - D.v_prev_pts >= 0.5), "yA", "oA"))
H.append(("[post-hoc] local infra-rinde -> contra (A)", ov & (D.l_tem_pts - D.l_prev_pts <= -0.5), "yA", "oA"))
H.append(("[post-hoc] visitante infra-rinde -> contra (H)", ovv & (D.v_tem_pts - D.v_prev_pts <= -0.5), "yH", "oH"))
H.append(("h2h >=60% empates (>=3 duelos) -> D", (D.h2h_n >= 3) & (D.h2h_dr >= 0.6), "yD", "oD"))
H.append(("h2h media >=3.5 goles (>=3 duelos) -> O", (D.h2h_n >= 3) & (D.h2h_tg >= 3.5), "yO", "oO"))
H.append(("local roja en último partido -> contra (A)", D.l_rojas_ult >= 1, "yA", "oA"))
H.append(("tiros a puerta: local ew >= visitante ew + 2 y cuota H>=2 -> H", (D.l_ew_stf - D.v_ew_stf >= 2) & (D.oH >= 2), "yH", "oH"))
H.append(("goles 1T: ambos >=4 seguidos con gol 1T -> O", (D.l_st_g1 >= 4) & (D.v_st_g1 >= 4), "yO", "oO"))
# referencia: ROI de apostar a TODO ese mercado (margen de Bet365)
for k, (y, o) in out_cols.items(): H.append((f"[referencia] todos -> {k}", pd.Series(True, index=D.index), y, o))
res = {"n_hipotesis": len(H), "hipotesis": []}
disc = D[D.fecha < "2025-07-01"]; blind = D[D.fecha >= "2025-07-01"]
for nom, m, y, o in H:
    md, mb = m[disc.index].fillna(False), m[blind.index].fillna(False)
    sd, sb = disc[md.values], blind[mb.values]
    sd = sd[sd[o].notna()]
    rd = roi_tab(sd, y, o)
    pnl = sd[y] * sd[o] - 1
    per = pnl.groupby(sd.temp).mean().mul(100).round(1).to_dict() if len(sd) else {}
    verde = sum(1 for v in per.values() if v > 0)
    pasa = bool(rd.get("n", 0) >= 100 and rd["roi"] > 0 and rd["z"] >= 2 and verde >= 4)
    rb = roi_tab(sb, y, o)
    res["hipotesis"].append(dict(regla=nom, descubrimiento=rd, por_temporada=per, verdes=f"{verde}/{len(per)}", pasa_filtro=pasa, ciego=rb))
    print(f"{nom:75s} D:{rd.get('n')} {rd.get('roi')}% z={rd.get('z')} {verde}/{len(per)} {'PASA' if pasa else ''} | ciego n={rb.get('n')} roi={rb.get('roi')} z={rb.get('z')}")
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1, default=str)
