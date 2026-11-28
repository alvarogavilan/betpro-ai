# Guía rápida: Radar BetPro

Unos 25 minutos, todo desde el iPhone. Vas a conseguir 4 cosas (A, B, C, D) y pegar un único comando.

> Las claves no se pegan nunca en el chat con Claude: solo en el servidor, cuando el instalador las pide.

---

## A · Clave de Betfair (gratis, 3 min)

1. Inicia sesión en Betfair en el navegador del iPhone.
2. Abre: **https://apps.betfair.com/visualisers/api-ng-account-operations/**
   - Si arriba el "Session Token" sale vacío, inicia sesión en https://www.betfair.com en esa misma pestaña y recarga.
3. Pulsa **createDeveloperAppKeys** → nombre: `radarbetpro` → **Execute**.
4. Pulsa **getDeveloperAppKeys** → **Execute**. Copia la clave que pone **DELAYED** (versión `1.0-DELAYED`).

👉 Esa es tu **A**. También te hará falta tu usuario y contraseña de Betfair.

Si te da error por ser una cuenta española, mira https://betfair-developer-docs.atlassian.net/wiki/x/fjYp y avisa a Claude.

## B · Bot de Telegram (1 min)

1. Abre **https://t.me/BotFather** → escribe `/newbot`.
2. Nombre: `Radar BetPro`. Usuario: algo que acabe en `bot`, por ejemplo `radarbetpro_alvaro_bot`.
3. Te da un token largo (`123456:ABC...`).

👉 Ese es tu **B**. Abre el enlace del bot nuevo que te da BotFather y pulsa **Iniciar**.

(El número de chat lo detecta el instalador solo.)

## C · Token de GitHub (2 min)

1. Abre **https://github.com/settings/personal-access-tokens/new**
2. Nombre: `servidor-radar` · Caducidad: **1 año**.
3. **Repository access** → **Only select repositories** → `betpro-ai`.
4. **Permissions** → **Contents** → **Read-only**.
5. **Generate token** y cópialo.

👉 Ese es tu **C**. Sirve para que el servidor descargue el código y se actualice solo cada noche.

## D · Servidor IONOS (10 min)

1. Contrata el VPS más barato en **https://www.ionos.es/servidores/vps**
   - Sistema: **Ubuntu 24.04** · Centro de datos: **España** o **Alemania**.
2. Cuando esté listo: **https://my.ionos.es** → **Servidores y cloud** → tu servidor. Copia la **IP** y la **contraseña** de `root`.
3. Para ver el panel web: en ese mismo sitio, **Red** → **Políticas de firewall** → añade **TCP puerto 8080**. Es opcional: sin esto los avisos de Telegram funcionan igual.

👉 IP y contraseña son tu **D**.

---

## Instalar (5 min)

1. Instala **Termius** (gratis) desde la App Store: https://termius.com
2. **New Host** → Hostname: tu IP · Username: `root` · Password: tu contraseña → conectar.
3. Pega este comando entero y pulsa Intro:

```bash
apt-get update -y && apt-get install -y git && read -r -p "Token de GitHub: " T && git clone "https://alvarogavilan:$T@github.com/alvarogavilan/betpro-ai" /opt/betpro-ai && bash /opt/betpro-ai/radar-betfair/instalar.sh
```

4. Contesta lo que te pregunta:
   - Token de GitHub → **C**
   - Clave de Betfair → **A**, luego tu usuario y contraseña de Betfair (comprueba al momento que funcionan)
   - Token de Telegram → **B**
   - Cuando te lo pida, envía `hola` a tu bot y pulsa Intro
   - Importe por aviso (Intro = 50 €)

Al terminar te llega a Telegram: **✅ Radar BetPro en marcha**, con el enlace de tu panel.

---

## Qué recibirás

- **⚽ LIVE GOLES**: gol en la 1ª parte o en el partido, con la cuota de Betfair (1.50 o más), la probabilidad (75 % o más) y el enlace al mercado.
- **💱 ARBITRAJE**: siempre pone "no es un aviso de goles" e indica cuánto poner en cada resultado.
- **📒 Resumen del día** a las 23:00: avisos, aciertos y beneficio.

Puede pasar un rato sin avisos: solo avisa cuando se cumplen las dos condiciones.

Todo es automático: se reinicia solo si falla, arranca con el servidor y se actualiza cada noche a las 04:30.

## Si algo falla

| Lo que pasa | Qué hacer |
|---|---|
| No llega el mensaje "en marcha" | En Termius: `journalctl -u betpro-radar -n 50 --no-pager` y manda captura a Claude |
| Error de Betfair | `sudo bash /opt/betpro-ai/radar-betfair/instalar.sh --reconfigurar` |
| El panel no abre | Abre el puerto 8080 (apartado D.3) |

## Cambiar ajustes (opcional)

`sudo nano /opt/betpro-ai/radar-betfair/.env`, cambia el valor y luego `sudo systemctl restart betpro-radar`:

`GOLES_CUOTA_MIN=1.50` · `GOLES_PROB_MIN=0.75` · `GOLES_IMPORTE=50` · `ARB_IMPORTE_TOTAL=100`
