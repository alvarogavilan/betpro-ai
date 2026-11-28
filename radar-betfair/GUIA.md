# Guía: poner en marcha el Radar BetPro

Tiempo total: unos 30–40 minutos. Todo se puede hacer desde el iPhone.

Necesitas 5 cosas. Apúntalas en una nota a medida que las consigas:

| # | Qué | Dónde se consigue |
|---|---|---|
| A | Clave de Betfair (la "DELAYED") | Paso 2 |
| B | Token del bot de Telegram | Paso 3 |
| C | Tu número de chat de Telegram | Paso 3 |
| D | IP y contraseña del servidor | Paso 4 |
| E | Token de GitHub (solo lectura) | Paso 5 |

Nunca pegues estas claves en el chat con Claude: solo en el servidor, cuando el instalador te las pida.

---

## Paso 1 · Unir la pull request

Abre la pull request de esta rama en GitHub (pestaña **Pull requests** del repo `betpro-ai`) y pulsa **Merge pull request** → **Confirm merge**.

## Paso 2 · Clave de Betfair (gratis)

1. Inicia sesión en tu cuenta de Betfair desde el navegador.
2. Abre la herramienta de cuentas de Betfair: <https://apps.betfair.com/visualisers/api-ng-account-operations/>
   - Si arriba no sale tu sesión ("Session Token" vacío), inicia sesión en <https://www.betfair.com> en esa misma pestaña y recarga.
3. En la lista de la izquierda pulsa **createDeveloperAppKeys**, escribe un nombre (por ejemplo `radarbetpro`) y pulsa **Execute**.
4. Pulsa **getDeveloperAppKeys** → **Execute**. Salen dos claves: copia la que pone **DELAYED** (versión `1.0-DELAYED`). Esa es tu **A**.

Si tu cuenta española no te deja crearla, guía oficial de Betfair: <https://betfair-developer-docs.atlassian.net/wiki/x/YSMp> (claves) y <https://betfair-developer-docs.atlassian.net/wiki/x/fjYp> (cuentas españolas). Avisa a Claude si se bloquea aquí.

## Paso 3 · Telegram

1. Abre <https://t.me/BotFather> → escribe `/mybots` → elige tu bot de BetPro → **API Token**. Cópialo: es tu **B**.
   - Si no tienes bot: escribe `/newbot`, ponle un nombre y te dará el token.
2. Abre tu bot y pulsa **Iniciar** (si no, no puede escribirte).
3. Abre <https://t.me/userinfobot> → **Iniciar**. El número que pone en **Id** es tu **C**.

## Paso 4 · Servidor IONOS

1. Entra en <https://www.ionos.es/servidores/vps> y contrata el VPS más barato.
   - Sistema operativo: **Ubuntu 24.04**. Centro de datos: **España** o **Alemania**.
2. Cuando esté listo, entra en <https://my.ionos.es> → **Servidores y cloud** → tu servidor. Copia la **IP** y la **contraseña inicial** (usuario `root`). Eso es tu **D**.
3. En ese mismo panel: **Red** → **Políticas de firewall** → tu política → añade una regla **TCP, puerto 8080**. Sin esto no podrás ver el panel web.

## Paso 5 · Token de GitHub (para descargar el código)

1. Abre <https://github.com/settings/personal-access-tokens/new>.
2. Nombre: `servidor-radar`. Caducidad: 1 año.
3. **Repository access** → **Only select repositories** → `betpro-ai`.
4. **Permissions** → **Contents** → **Read-only**.
5. **Generate token** y cópialo: es tu **E**.

## Paso 6 · Conectarte al servidor desde el iPhone

1. Instala **Termius** (gratis) desde la App Store: <https://termius.com>
2. **New Host** → Hostname: la IP (**D**) · Username: `root` · Password: la contraseña (**D**) → conectar.

## Paso 7 · Instalar (copia y pega)

Pega este bloque tal cual en Termius y pulsa Intro:

```bash
apt-get update && apt-get install -y git && git clone https://github.com/alvarogavilan/betpro-ai /opt/betpro-ai
```

Cuando pida **Username** escribe `alvarogavilan`; en **Password** pega el token de GitHub (**E**).

Después pega:

```bash
sudo bash /opt/betpro-ai/radar-betfair/instalar.sh
```

El instalador te pedirá, una a una, **A**, tu usuario y contraseña de Betfair, **B**, **C** y el importe fijo por aviso. Al terminar te enseña el **enlace de tu panel**: guárdalo en favoritos.

## Paso 8 · Comprobar que funciona

- Abre el enlace del panel. Arriba debe poner "Último ciclo" con la hora actual y sin errores en rojo.
- Pestañas: **⚽ Live goles** (partidos en directo y su probabilidad), **💱 Arbitraje** y **📒 Registro**.
- Los avisos llegan a Telegram:
  - **⚽ LIVE GOLES**: gol en la 1ª parte o en el partido, con la cuota de Betfair, la probabilidad y el enlace al mercado.
  - **💱 ARBITRAJE**: dice siempre "no es un aviso de goles" e indica cuánto poner en cada resultado.

Puede pasar un rato sin avisos: solo avisa cuando la cuota es de 1.50 o más **y** la probabilidad es del 75 % o más.

## Si algo falla

| Lo que ves | Qué hacer |
|---|---|
| El panel no abre | Revisa el puerto 8080 del paso 4.3 |
| "Login Betfair fallido" en el panel | Usuario, contraseña o clave mal escritos: `sudo bash /opt/betpro-ai/radar-betfair/instalar.sh --reconfigurar` |
| No llegan mensajes de Telegram | Pulsa **Iniciar** en tu bot (paso 3.2) y revisa el chat ID |
| Cualquier otra cosa | En Termius: `journalctl -u betpro-radar -n 50 --no-pager` y manda una captura a Claude |

## Actualizar cuando Claude haga mejoras

```bash
cd /opt/betpro-ai && sudo git pull && sudo systemctl restart betpro-radar
```

## Ajustes opcionales

Se cambian en `/opt/betpro-ai/radar-betfair/.env` (con `sudo nano`) y luego `sudo systemctl restart betpro-radar`:

- `GOLES_CUOTA_MIN=1.50` · `GOLES_CUOTA_MAX=1.90` · `GOLES_PROB_MIN=0.75` · `GOLES_IMPORTE=50`
- `ARB_IMPORTE_TOTAL=100` · `BETFAIR_COMMISSION=0.05`
