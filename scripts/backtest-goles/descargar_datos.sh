#!/usr/bin/env bash
# Descarga los CSV gratuitos de football-data.co.uk usados por backtest_goles.py
# Uso: bash descargar_datos.sh <carpeta_destino>
set -euo pipefail
dest="${1:?carpeta destino}"; mkdir -p "$dest"
for s in 2425 2526 2627; do
  for d in E0 E1 E2 E3 EC SC0 SC1 SC2 SC3 D1 D2 I1 I2 SP1 SP2 F1 F2 N1 B1 P1 T1 G1; do
    curl -sfL --max-time 30 -o "$dest/${d}_${s}.csv" "https://football-data.co.uk/mmz4281/$s/$d.csv" || echo "sin datos: $d $s"
  done
done
