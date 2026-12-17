#!/usr/bin/env bash
# Análisis completo en Actions: mes a mes (descarga → ordenar por cartera y mercado → posiciones), ganadores, copiar.
set -u
D=scripts/comite/poly_ganadores; R=$GITHUB_REPOSITORY; mkdir -p pos res ops tk
export LC_ALL=C
python $D/leaderboard.py res/leaderboard.json 2000 | tee res/leaderboard.txt
RID=$(gh api "repos/$R/releases/tags/$REL" --jq .id)
MESES=$(gh api "repos/$R/releases/$RID/assets?per_page=100" --paginate --jq '.[].name' | grep -oE '^ops_[0-9]{4}-[0-9]{2}' | sort -u | sed 's/ops_//')
YA=$(gh api "repos/$R/releases/$RID/assets?per_page=100" --paginate --jq '.[].name' | grep -E '^pos_' || true)
for M in $MESES; do
  if [ "${REHACER:-no}" != si ] && echo "$YA" | grep -qx "pos_$M.tsv.gz"; then gh release download "$REL" -R "$R" -p "pos_$M.tsv.gz" -D pos --clobber; echo "$M: posiciones ya calculadas"; continue; fi
  rm -f ops/*; gh release download "$REL" -R "$R" -p "ops_${M}_r*.tsv.gz" -D ops
  zcat ops/*.tsv.gz | sort -t$'\t' -k7,7 -k2,2 -S 5G --parallel=4 -T tk | python $D/posiciones.py datos/catalogo.jsonl.gz | gzip -1 > pos/pos_$M.tsv.gz
  gh release upload "$REL" pos/pos_$M.tsv.gz --clobber -R "$R"
  echo "$M: $(ls ops | wc -l) ficheros → $(zcat pos/pos_$M.tsv.gz | wc -l) posiciones · $(date -u +%T)"
done
cp res/leaderboard.json res/ 2>/dev/null
python $D/ganadores.py datos/catalogo.jsonl.gz pos res | tee res/ganadores.txt
# filas de tomador de los mercados objetivo (meses de ELEGIR y CIEGO), ordenadas por mercado y hora
: > tk/obj.tsv
for M in $MESES; do
  rm -f ops/*; gh release download "$REL" -R "$R" -p "ops_${M}_r*.tsv.gz" -D ops
  zcat ops/*.tsv.gz | awk -F'\t' 'NR==FNR{m[$1];next} ($2 in m) && $8=="T" {print $1"\t"$2"\t"$3"\t"$4"\t"$5}' res/mercados_objetivo.txt - >> tk/obj.tsv
done
sort -t$'\t' -k2,2n -k1,1n -S 5G -T tk tk/obj.tsv | python $D/copiar.py datos/catalogo.jsonl.gz res | tee res/copiar.txt
python $D/cruce.py datos/catalogo.jsonl.gz pos res | tee res/cruce.txt || true
# ganadores.json (seudónimos de los persistentes) a la release para el registro en papel diario
python - <<'PY'
import json
s = json.load(open('res/seleccion.json'))
json.dump(dict(PERS=s['PERS'], SEL2=s['SEL2'], C2=s['C2']), open('res/ganadores.json', 'w'))
PY
gh release upload "$REL" res/ganadores.json --clobber -R "$R"
gzip -k res/senales.tsv.gz 2>/dev/null; true
