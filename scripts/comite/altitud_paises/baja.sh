# baja lo de altpaises de la release. Uso: baja.sh <carpeta>
cd "$1"; R=repos/alvarogavilan/betpro-ai; ID=$(gh api $R/releases/tags/biblioteca-datos --jq .id)
gh api --paginate "$R/releases/$ID/assets?per_page=100" --jq '.[]|select(.name|startswith("altpaises__"))|[.name,.id]|@tsv' | while IFS=$'\t' read n i; do gh api -H "Accept: application/octet-stream" $R/releases/assets/$i > $n; done; ls -la
