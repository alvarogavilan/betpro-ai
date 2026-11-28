#!/usr/bin/env bash
# Instalador del Radar BetPro. Uso: sudo bash instalar.sh   (o --reconfigurar para cambiar claves)
# Pregunta las claves una a una, las comprueba, las guarda solo en este servidor y deja:
#  - el radar como servicio (se reinicia solo y arranca con el servidor);
#  - una actualización automática cada noche desde GitHub.
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then echo "Ejecútalo con sudo: sudo bash instalar.sh"; exit 1; fi
DIR="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$DIR/.." && pwd)"
ENVF="$DIR/.env"
ok() { printf '\033[32m✔ %s\033[0m\n' "$1"; }
warn() { printf '\033[33m! %s\033[0m\n' "$1"; }

echo "== 1/5 Preparando el servidor"
need_node=1
if command -v node >/dev/null 2>&1; then
  [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ] && need_node=0
fi
if [ "$need_node" -eq 1 ]; then
  apt-get update -y
  apt-get install -y ca-certificates curl
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
command -v curl >/dev/null || apt-get install -y curl
id betpro >/dev/null 2>&1 || useradd -r -m -s /usr/sbin/nologin betpro
ok "Node $(node --version) listo"

q() { printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'; }
ask() { local v=""; while [ -z "$v" ]; do read -r -p "$1: " v </dev/tty; done; printf '%s' "$v"; }
ask_secret() { local v=""; while [ -z "$v" ]; do read -r -s -p "$1 (no se verá al escribir): " v </dev/tty; echo >&2; done; printf '%s' "$v"; }

betfair_login() { # $1 appkey $2 user $3 pass -> imprime el estado
  APP="$1" USR="$2" PAS="$3" node -e '
    fetch("https://identitysso.betfair.es/api/login",{method:"POST",headers:{"X-Application":process.env.APP,Accept:"application/json","Content-Type":"application/x-www-form-urlencoded"},
      body:new URLSearchParams({username:process.env.USR,password:process.env.PAS})})
    .then(r=>r.json()).then(d=>console.log(d.status==="SUCCESS"?"OK":(d.error||d.status||"ERROR"))).catch(e=>console.log("SIN_CONEXION"))'
}

telegram_chat_id() { # $1 token, $2 "private" o "channel" -> id del último chat de ese tipo, o ERROR:...
  TGT="$1" KIND="$2" node -e '
    fetch(`https://api.telegram.org/bot${process.env.TGT}/getUpdates`).then(r=>r.json()).then(d=>{
      if(!d.ok){console.log("ERROR:"+(d.description||"token"));return}
      const chats=[...d.result].reverse().map(u=>(u.message||u.edited_message||u.channel_post||u.my_chat_member||{}).chat).filter(Boolean);
      const c=chats.find(c=>process.env.KIND==="channel"?c.type==="channel":c.type==="private");
      console.log(c?String(c.id):"VACIO")}).catch(()=>console.log("ERROR:sin_conexion"))'
}

telegram_webhook_off() { # el bot antiguo de BetPro puede tener un webhook activo que impide leer mensajes
  TGT="$1" node -e 'fetch(`https://api.telegram.org/bot${process.env.TGT}/deleteWebhook`).then(r=>r.json()).then(d=>console.log(d.ok?"OK":"ERROR")).catch(()=>console.log("ERROR"))'
}

echo "== 2/5 Claves"
if [ -f "$ENVF" ] && [ "${1:-}" != "--reconfigurar" ]; then
  ok "Ya hay claves guardadas (para cambiarlas: sudo bash instalar.sh --reconfigurar)"
else
  while true; do
    USR="$(ask "Usuario de Betfair")"
    PAS="$(ask_secret "Contraseña de Betfair")"
    echo "Creando tu clave gratuita de Betfair..."
    k="$(BF_USER="$USR" BF_PASS="$PAS" node "$DIR/src/crear-clave.mjs")"
    if [ "${k%% *}" = "OK" ]; then
      APP="${k#OK }"; ok "Clave de Betfair creada automáticamente"
    else
      warn "No he podido crearla solo (${k#ERROR })."
      case "$k" in *INVALID_USERNAME_OR_PASSWORD*) warn "Usuario o contraseña incorrectos."; continue;; esac
      echo "Créala a mano (apartado A de la guía) y pégala aquí."
      APP="$(ask "Clave de aplicación de Betfair (la DELAYED)")"
    fi
    r="$(betfair_login "$APP" "$USR" "$PAS")"
    if [ "$r" = "OK" ]; then ok "Betfair conectado"; break; fi
    warn "Betfair no acepta los datos ($r). Revisa clave, usuario y contraseña."
    [ "$(ask "¿Volver a intentarlo? (s/n)")" = "s" ] || { warn "Sigo sin comprobar Betfair."; break; }
  done

  TGT="$(ask_secret "Token del bot de Telegram")"
  echo "Abre tu bot en Telegram, pulsa Iniciar y envíale la palabra: hola"
  read -r -p "Cuando lo hayas enviado, pulsa Intro..." _ </dev/tty
  TGC="$(telegram_chat_id "$TGT" private)"
  case "$TGC" in *webhook*)
    warn "Este bot está conectado al BetPro antiguo (webhook) y por eso no puedo leer tus mensajes."
    if [ "$(ask "¿Lo desconecto del BetPro antiguo para usarlo aquí? (s/n)")" = "s" ]; then
      telegram_webhook_off "$TGT" >/dev/null
      echo "Hecho. Envía otra vez la palabra hola a tu bot."
      read -r -p "Cuando lo hayas enviado, pulsa Intro..." _ </dev/tty
      TGC="$(telegram_chat_id "$TGT" private)"
    fi;;
  esac
  case "$TGC" in
    ERROR:*|VACIO)
      warn "No he podido leer tu chat automáticamente ($TGC)."
      echo "Abre https://t.me/userinfobot , pulsa Iniciar y copia el número de 'Id'."
      TGC="$(ask "Tu número de chat de Telegram")";;
    *) ok "Chat privado detectado";;
  esac

  if [ "$(ask "¿Quieres los avisos también en tu canal de Telegram? (s/n)")" = "s" ]; then
    echo "El bot debe ser administrador del canal. Publica en el canal la palabra: radar"
    read -r -p "Cuando la hayas publicado, pulsa Intro..." _ </dev/tty
    CH="$(telegram_chat_id "$TGT" channel)"
    case "$CH" in
      ERROR:*|VACIO) warn "No he encontrado el canal ($CH). Los avisos irán solo a tu chat privado.";;
      *) TGC="$TGC,$CH"; ok "Canal detectado: los avisos irán al chat privado y al canal";;
    esac
  fi

  IMP="$(read -r -p "Importe fijo por aviso de goles en euros [50]: " v </dev/tty; printf '%s' "${v:-50}")"
  DTK="$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  IP="$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')"
  umask 077
  {
    echo "BETFAIR_APP_KEY=\"$(q "$APP")\""
    echo "BETFAIR_USERNAME=\"$(q "$USR")\""
    echo "BETFAIR_PASSWORD=\"$(q "$PAS")\""
    echo "TELEGRAM_BOT_TOKEN=\"$(q "$TGT")\""
    echo "TELEGRAM_CHAT_ID=\"$(q "$TGC")\""
    echo "DASHBOARD_TOKEN=\"$DTK\""
    echo "PUBLIC_URL=\"http://$IP:8080/?t=$DTK\""
    echo "GOLES_IMPORTE=\"$(q "$IMP")\""
    echo "DATA_DIR=\"$DIR/data/\""
  } > "$ENVF"
fi
chown -R betpro:betpro "$REPO"
chmod 600 "$ENVF"

echo "== 3/5 Comprobando el programa"
sudo -u betpro node --test "$DIR/test/radar.test.mjs" >/dev/null && ok "Pruebas superadas"

echo "== 4/5 Arrancando el radar"
sed -e "s#/opt/betpro-ai/radar-betfair#$DIR#g" "$DIR/betpro-radar.service" > /etc/systemd/system/betpro-radar.service
cat > /etc/systemd/system/betpro-update.service <<EOF
[Unit]
Description=Actualiza el Radar BetPro desde GitHub
[Service]
Type=oneshot
ExecStart=/bin/bash $DIR/actualizar.sh
EOF
cat > /etc/systemd/system/betpro-update.timer <<EOF
[Unit]
Description=Actualización nocturna del Radar BetPro
[Timer]
OnCalendar=*-*-* 04:30:00
Persistent=true
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable betpro-radar betpro-update.timer >/dev/null 2>&1
systemctl restart betpro-radar
systemctl start betpro-update.timer
sleep 10

echo "== 5/5 Resultado"
if systemctl is-active --quiet betpro-radar; then ok "Radar funcionando"; else warn "El radar no arrancó; mira: journalctl -u betpro-radar -n 50"; fi
journalctl -u betpro-radar -n 5 --no-pager || true
PANEL="$(sed -n 's/^PUBLIC_URL="\(.*\)"$/\1/p' "$ENVF")"
echo
echo "============================================================"
echo " ✅ Listo. Te llegará a Telegram: «Radar BetPro en marcha»."
echo " Panel (guárdalo en favoritos): $PANEL"
echo " Se actualiza solo cada noche a las 04:30."
echo "============================================================"
