"""Tablas resumen del walk-forward por temporada. Uso: python3 resumen_temporadas.py res_temporadas.json"""
import json, sys
R = json.load(open(sys.argv[1]))
print("Mejora de log-loss vs mercado recalibrado (x1000, + = forma ayuda; ee entre paréntesis)")
for y in ("yH", "yD", "yA", "yO", "y1"):
    print(" ", y)
    for g in ("actual", "anterior", "reciente", "toda_forma"):
        row = [f"{S}: {R[S][y][g]['mejora_x1000']:+.2f}({R[S][y][g]['ee']:.2f}) ini{R[S][y][g]['inicio_x1000']:+.2f}" for S in R if y in R[S]]
        print(f"    {g:11s}", " | ".join(row))
print("\nApuestas por temporada (reglas fijas a priori)")
for y, keys in (("yH", ["valor", "valor&forma_apoya", "valor&forma_contradice", "autonoma_EV>=5%"]), ("yD", ["valor", "valor&forma_apoya", "valor&forma_contradice", "autonoma_EV>=5%"]),
                ("yA", ["valor", "valor&forma_apoya", "valor&forma_contradice", "autonoma_EV>=5%"]), ("yO", ["valor", "valor&forma_apoya", "valor&forma_contradice", "autonoma_EV>=5%", "U_valor", "U_valor&forma_apoya", "U_autonoma_EV>=5%"])):
    print(" ", y)
    for k in keys:
        row = [f"{S}: n={R[S][y][k].get('n')} {R[S][y][k].get('roi')}%" for S in R if y in R[S] and k in R[S][y]]
        print(f"    {k:24s}", " | ".join(row))
    row = [f"{S}: {R[S][y]['resid_vs_justo']['dif_pp']:+.2f}pp({R[S][y]['resid_vs_justo']['ee_pp']:.2f})" for S in R if y in R[S] and 'resid_vs_justo' in R[S][y]]
    print(f"    {'exceso apoya-contradice':24s}", " | ".join(row))
