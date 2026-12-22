#!/bin/bash
# Despachador: vcr.sh <orden> <dir_datos> [extra]
pip install -q numpy pandas >/dev/null 2>&1 || true
D=$(cd "$(dirname "$0")" && pwd); ORD=$1; OUT=$2; EXTRA=$3
case "$ORD" in
  sondeo)   python3 -I "$D/sondeo.py" "$OUT/sondeo" ;;
  sondeo2)  python3 -I "$D/sondeo2.py" "$OUT/sondeo2" ;;
  sondeo3)  python3 -I "$D/sondeo3.py" "$OUT/sondeo3" ;;
  sondeo4)  python3 -I "$D/sondeo4.py" "$OUT/sondeo4" ;;
  sondeo5)  python3 -I "$D/sondeo5.py" "$OUT/sondeo5" ;;
  descarga) python3 -I "$D/descarga.py" "$OUT" "$EXTRA" ;;
  mercado)  python3 -I "$D/mercado.py" "$OUT" ;;
  analisis) python3 -I "$D/analisis.py" "$OUT" "$EXTRA" | tee "$OUT/salida_analisis.txt" ;;
  todo)     python3 -I "$D/descarga.py" "$OUT" "$EXTRA"; python3 -I "$D/mercado.py" "$OUT"; python3 -I "$D/analisis.py" "$OUT" | tee "$OUT/salida_analisis.txt" ;;
  registro) python3 -I "$D/registro.py" "$OUT" "$EXTRA" ;;
  *) echo "orden desconocida: $ORD"; exit 1 ;;
esac
