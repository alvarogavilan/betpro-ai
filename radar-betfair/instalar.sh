#!/usr/bin/env bash
# Instalador del Radar BetPro. Uso: sudo bash instalar.sh
# Pregunta las claves una a una, las guarda solo en este servidor y deja el radar
# funcionando como servicio (se reinicia solo y arranca con el servidor).
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then echo "Ejecútalo con sudo: sudo bash instalar.sh"; exit 1; fi
DIR="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$DIR/.." && pwd)"
ENVF="$DIR/.env"

echo "== 1/4 Instalando Node.js (si hace falta)"
need_node=1
if command -v node >/dev/null 2>&1; then
  major="$(node -p 'process.versions.node.split(".")[0]')"
  [ "$major" -ge 20 ] && need_node=0
fi
if [ "$need_node" -eq 1 ]; then
  apt-get update -y
  apt-get install -y ca-certificates curl
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
node --version

echo "== 2/4 Usuario del servicio"
id betpro >/dev/null 2>&1 || useradd -r -m -s /usr/sbin/nologin betpro

q() { printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'; }
ask() { local v=""; while [ -z "$v" ]; do read -r -p "$1: " v </dev/tty; done; printf '%s' "$v"; }
ask_secret() { local v=""; while [ -z "$v" ]; do read -r -s -p "$1 (no se verá al escribir): " v </dev/tty; echo >&2; done; printf '%s' "$v"; }

echo "== 3/4 Claves"
if [ -f "$ENVF" ] && [ "${1:-}" != "--reconfigurar" ]; then
  echo "Ya hay claves guardadas. Para cambiarlas: sudo bash instalar.sh --reconfigurar"
else
  APP="$(ask "Clave de aplicación de Betfair (la DELAYED)")"
  USR="$(ask "Usuario de Betfair")"
  PAS="$(ask_secret "Contraseña de Betfair")"
  TGT="$(ask_secret "Token del bot de Telegram")"
  TGC="$(ask "Tu número de chat de Telegram (chat ID)")"
  IMP="$(read -r -p "Importe fijo por aviso de goles en euros [50]: " v </dev/tty; printf '%s' "${v:-50}")"
  DTK="$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  umask 077
  {
    echo "BETFAIR_APP_KEY=\"$(q "$APP")\""
    echo "BETFAIR_USERNAME=\"$(q "$USR")\""
    echo "BETFAIR_PASSWORD=\"$(q "$PAS")\""
    echo "TELEGRAM_BOT_TOKEN=\"$(q "$TGT")\""
    echo "TELEGRAM_CHAT_ID=\"$(q "$TGC")\""
    echo "DASHBOARD_TOKEN=\"$DTK\""
    echo "GOLES_IMPORTE=\"$(q "$IMP")\""
    echo "DATA_DIR=\"$DIR/data/\""
  } > "$ENVF"
fi
chown -R betpro:betpro "$REPO"
chmod 600 "$ENVF"

echo "== 4/4 Arrancando el servicio"
sudo -u betpro node --test "$DIR/test/radar.test.mjs" >/dev/null && echo "Pruebas: OK"
sed -e "s#/opt/betpro-ai/radar-betfair#$DIR#g" "$DIR/betpro-radar.service" > /etc/systemd/system/betpro-radar.service
systemctl daemon-reload
systemctl enable betpro-radar >/dev/null 2>&1
systemctl restart betpro-radar
sleep 8

IP="$(hostname -I | awk '{print $1}')"
TOKEN="$(sed -n 's/^DASHBOARD_TOKEN="\(.*\)"$/\1/p' "$ENVF")"
echo
echo "Últimas líneas del radar:"
journalctl -u betpro-radar -n 8 --no-pager || true
echo
echo "============================================================"
echo " Radar instalado."
echo " Panel:   http://$IP:8080/?t=$TOKEN"
echo " (guarda este enlace; es tu acceso privado)"
echo " Ver actividad:   journalctl -u betpro-radar -f"
echo " Actualizar:      cd $REPO && sudo git pull && sudo systemctl restart betpro-radar"
echo "============================================================"
