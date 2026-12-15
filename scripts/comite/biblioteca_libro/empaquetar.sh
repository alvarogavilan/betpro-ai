#!/usr/bin/env bash
# Mueve los días ya cerrados de un registro (<dir>/fotos/<AAAA-MM-DD>/*.jsonl.gz) a UN fichero por día en una release
# (los gzip se concatenan: Python y Node los leen como un solo fichero) y deja la rama de datos solo con el día en curso
# y el estado, en un commit sin historia: así la rama no crece sin fin y los días cerrados quedan en la release.
# Uso: empaquetar.sh <dir> <rama> <release> <prefijo>      (necesita GH_TOKEN y GITHUB_REPOSITORY)
set -u
DIR=$1; RAMA=$2; REL=$3; PRE=$4
R=$GITHUB_REPOSITORY; HOY=$(date -u +%F); HECHO=0; TMP=${RUNNER_TEMP:-/tmp}
gh api "repos/$R/releases/tags/$REL" >/dev/null 2>&1 || gh api -X POST "repos/$R/releases" -f tag_name="$REL" -f target_commitish=main \
  -f name="Biblioteca · libro (registro hacia delante)" \
  -f body="Días cerrados de los registros de la biblioteca: libro_<día> (Polymarket y Kalshi, bid/ask) y smk_<día> (Smarkets, apertura y horas antes). Formato en scripts/comite/biblioteca_libro/ y docs/biblioteca.md." >/dev/null
for d in "$DIR"/fotos/*/; do
  [ -d "$d" ] || continue
  DIA=$(basename "$d"); [[ "$DIA" < "$HOY" ]] || continue
  OUT="$TMP/${PRE}_${DIA}.jsonl.gz"; rm -f "$OUT" "$OUT.prev"
  gh release download "$REL" -R "$R" -p "${PRE}_${DIA}.jsonl.gz" -O "$OUT.prev" >/dev/null 2>&1 || rm -f "$OUT.prev"
  cat $( [ -s "$OUT.prev" ] && echo "$OUT.prev" ) $(ls "$d"*.jsonl.gz | sort) > "$OUT"
  if gh release upload "$REL" "$OUT" --clobber -R "$R"; then rm -rf "$d"; HECHO=1; echo "empaquetado $DIA → release $REL ($(du -h "$OUT" | cut -f1))"; fi
done
if [ $HECHO = 1 ]; then
  ( cd "$DIR" && git checkout -q --orphan nueva_$$ && git add -A && git commit -qm "registro $HOY (los días anteriores están en la release $REL)" \
    && git push -qf origin HEAD:"$RAMA" && echo "rama $RAMA reiniciada sin historia" )
fi
exit 0
