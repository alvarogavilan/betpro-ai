"""Registro en papel (sin dinero) de copiar a los ganadores persistentes. Solo se activa si el análisis lo aprobó a
ciegas (ganadores.json con "aprobado": true). Si no, no hace nada y lo dice.
Uso: python3 papel.py <ganadores.json> <catalogo.jsonl.gz> <dir>"""
import sys, json
g = json.load(open(sys.argv[1]))
if not g.get('aprobado'):
    print('copiar a los ganadores NO aprobó a ciegas: no se registra nada en papel (ver RESULTADOS.md)')
    sys.exit(0)
print('aprobado: falta implementar el registro (no debería ocurrir sin revisar)')
