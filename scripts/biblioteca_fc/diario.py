"""Paso diario: elige las ligas que llevan más tiempo sin actualizar (según los documentos ya guardados en la base de
datos de la app, colección «fc_actual») y descarga sus partidos de esta temporada con actualizar.py.
Uso: python3 -I diario.py <carpeta_docs_leidos_de_la_bd> <carpeta_docs_nuevos> [max_consultas]
Deja en <carpeta_docs_nuevos> un JSON por liga (doc_id = código de liga) para subirlo con ArtifactData.
"""
import glob, json, os, subprocess, sys
LEIDOS, NUEVOS = sys.argv[1], sys.argv[2]; MAX = sys.argv[3] if len(sys.argv) > 3 else "23"
aqui = os.path.dirname(os.path.abspath(__file__)); raiz = os.path.join(aqui, "..", "..", "radar-betfair", "analizador")
est = json.load(open(os.path.join(raiz, "fc_estado.json")))
for f in glob.glob(os.path.join(LEIDOS, "**", "*.json"), recursive=True):
    try:
        d = json.load(open(f)); d = d.get("data", d)
        if d.get("codigo"): est["actualizado"][d["codigo"]] = max(est["actualizado"].get(d["codigo"], ""), d.get("actualizado", ""))
    except (ValueError, AttributeError): pass
tmp_est = "/tmp/fc_estado_diario.json"; json.dump(est, open(tmp_est, "w"))
import shutil; tmp_fc = "/tmp/fc_diario.json"; shutil.copy(os.path.join(raiz, "fc.json"), tmp_fc)
subprocess.run([sys.executable, "-I", os.path.join(aqui, "actualizar.py"), tmp_fc, tmp_est, MAX, NUEVOS], check=True)
print("documentos listos en", NUEVOS, sorted(os.listdir(NUEVOS)))
