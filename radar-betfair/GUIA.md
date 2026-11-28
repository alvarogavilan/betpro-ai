# 📘 Guía para principiantes: instalar el Radar BetPro

**Tiempo:** unos 30 minutos · **Coste:** solo el servidor de IONOS · **Dispositivo:** tu iPhone

Al terminar te llegarán a tu Telegram privado los avisos **⚽ LIVE GOLES** y **💱 ARBITRAJE**, sin que tengas que hacer nada más.

Hazlo **en este orden**. Abre las **Notas** del iPhone y crea una nota llamada **"Radar"**: ahí irás pegando lo que copies.

> 🔒 Lo que copies en la nota es privado. **No se lo mandes a nadie** (tampoco a Claude).

---

## 📱 PASO 0 · Tu app ya funciona (úsala desde hoy)

Mientras instalas el radar, ya puedes usar el **Analizador BetPro**: subes una captura del partido en directo y te dice **ENTRA / ESPERA / NO**.

**Enlace:** **https://claude.ai/artifact/JZaTQXBkEjFDxYc4B84a6w**

**Cómo abrirla (elige UNA forma):**

**Forma 1 · Desde la app de Claude (la más fácil)**
1. En este chat con Claude, **toca el enlace** de arriba.
2. Si se abre dentro de la app de Claude: ya está, la estás usando.

**Forma 2 · Desde Safari (para tener el icono en la pantalla de inicio)**
1. En este chat, **mantén pulsado** el enlace → **Copiar** (o "Copiar enlace").
2. Abre **Safari** (la brújula azul).
3. Toca la **barra de direcciones** de abajo → mantén pulsado → **Pegar e ir**.
4. Si sale **"Iniciar sesión"** o **"Log in"**: entra con **la misma cuenta que usas en la app de Claude** (mismo correo, Google o Apple). Si eliges correo, te llega un código por email: cópialo y pégalo.
5. Ya ves el **Analizador BetPro**.
6. Para dejarla como app en tu pantalla de inicio:
   - Si se abre un panel **"Compartir este artefacto"**, ciérralo con la **X**: ese es de Claude y no sirve para esto.
   - Ignora el aviso de arriba **"Ábrelo en la app Claude"**.
   - Abajo a la derecha, pulsa los **tres puntos (•••)** de Safari → **Compartir** → desliza hacia abajo → **Añadir a pantalla de inicio** → nombre `BetPro` → **Añadir**.
   - Si no ves "Añadir a pantalla de inicio", pulsa **Editar acciones** al final de esa lista y actívala.

**Si sale "no encontrado", "sin acceso" o una página en blanco:** estás con otra cuenta en Safari. Ve a **https://claude.ai**, cierra sesión (tu inicial arriba → Cerrar sesión), vuelve a entrar con tu cuenta de siempre y repite desde el paso 3.

**Qué verás al abrirla:**
- Arriba, **"Qué buscar hoy"**: las ligas con más goles, los equipos con más goles en la 1ª parte y un **buscador** para consultar cualquier equipo al momento (posición, goles, casa/fuera, % de partidos con más de 2,5, gol en la 1ª parte).
- Los **avisos automáticos** ("este partido, este gol, esta cuota") **no salen aquí**: llegan a tu **Telegram** cuando instales el radar (pasos 1–5).

**Cómo usarla en un partido:**
1. En Bet365, abre el partido con la pestaña **Estadísticas** y la tabla de **1ª mitad - Goles** a la vista → haz captura.
2. Abre **BetPro** → elige la captura → **Leer captura** (la primera vez te pide permiso para usar Claude: acéptalo).
3. Revisa el **minuto** (si no se ve en la captura, escríbelo).
4. Mira el veredicto: ✅ **ENTRA** / ⚠️ **ESPERA** / ❌ **NO**, el % y la cuota mínima. Debajo verás la **biblioteca**: posición y goles de los dos equipos.
5. Si entras: paso 4 → importe y cuota → **Apuntar**. Al acabar, en el paso 5 pulsa **Ganada** o **Perdida**. El **calendario** se pinta solo en verde o rojo.

---

## PASO 1 · Copiar el token de tu bot de Telegram (1 minuto)

Vas a usar el bot que ya tienes en tu canal: **🔵BetPro AI Alerts Álvaro🔵**.

1. Abre este enlace en el iPhone: **https://t.me/BotFather**
2. Escribe y envía: `/mybots`
3. Pulsa en **BetPro AI Alerts Álvaro** → pulsa **API Token**.
4. Te enseña un texto así: `123456789:AAH...xyz` (números, dos puntos y letras).
5. **Mantén pulsado** ese texto → **Copiar** → pégalo en tu nota como:
   **TELEGRAM:** `123456789:AAH...xyz`
   ⚠️ No pulses "Revoke" (eso cambiaría el token).
6. Abre el chat privado con ese bot (búscalo en Telegram por su nombre) y pulsa **Iniciar** si te sale el botón.

✅ Paso 1 terminado.

---

## PASO 2 · Crear el permiso de GitHub (3 minutos)

Sirve para que el servidor pueda descargar el radar y actualizarse solo.

1. Abre: **https://github.com/settings/personal-access-tokens/new** (si te pide iniciar sesión, entra con tu cuenta de GitHub).
2. Rellena:
   - **Token name:** `servidor-radar`
   - **Expiration:** elige **Custom** y pon una fecha dentro de **1 año** (o la más larga que te deje).
   - **Repository access:** marca **Only select repositories** → en el desplegable elige **betpro-ai**.
3. Baja a **Permissions** → **Repository permissions** → busca **Contents** → cámbialo a **Read-only**.
   (No toques nada más.)
4. Baja del todo y pulsa **Generate token** → confirma **Generate token**.
5. Aparece un texto que empieza por `github_pat_...`. Pulsa el icono de **copiar** al lado y pégalo en tu nota como:
   **GITHUB:** `github_pat_...`

⚠️ Solo se ve una vez. Si cierras la página sin copiarlo, repite el paso 2.

✅ Paso 2 terminado.

---

## PASO 3 · Contratar el servidor en IONOS (10 minutos)

1. Abre: **https://www.ionos.es/servidores/vps**
2. Elige el plan **más barato** y pulsa **Contratar** (o "Lo quiero").
3. Durante la compra, cuando te pregunte:
   - **Sistema operativo / imagen:** **Ubuntu 24.04**
   - **Centro de datos / ubicación:** **España** (si no aparece, **Alemania**)
4. Completa el pago con tus datos.
5. Cuando esté listo (unos minutos; te llega un correo), entra en **https://my.ionos.es** → **Servidores y cloud** → pulsa en tu servidor.
6. Copia en tu nota:
   - **IP:** la dirección (cuatro números con puntos, por ejemplo `82.165.10.20`)
   - **CONTRASEÑA SERVIDOR:** la contraseña inicial de **root** (suele estar en "Datos de acceso"; pulsa el ojo 👁 para verla)
7. **(Recomendado, para ver el panel web)** En el menú de la izquierda: **Red** → **Políticas de firewall** → pulsa tu política → **Añadir regla** → Protocolo **TCP**, Puerto **8080** → **Guardar**.

✅ Paso 3 terminado. Tu nota ya tiene: TELEGRAM, GITHUB, IP y CONTRASEÑA SERVIDOR.

---

## PASO 4 · Conectarte al servidor con Termius (3 minutos)

1. Instala **Termius** desde la App Store (gratis): busca "Termius" o abre **https://termius.com**
2. Ábrela. Si te pide crear cuenta, puedes pulsar **Skip / Continuar sin cuenta**.
3. Pulsa **+** (o **New Host**) y rellena:
   - **Alias:** `Radar`
   - **Hostname:** tu **IP**
   - **Username:** `root`
   - **Password:** tu **CONTRASEÑA SERVIDOR**
4. Guarda (✓ o **Save**) y pulsa sobre **Radar** para conectar.
5. Si sale un aviso de "fingerprint" o "huella", pulsa **Continue / Aceptar**.
6. Verás una pantalla negra con algo como `root@ubuntu:~#`. Ya estás dentro.

✅ Paso 4 terminado.

---

## PASO 5 · Instalar el radar (5 minutos)

1. Copia **este comando entero** (mantén pulsado → Copiar):

```
apt-get update -y && apt-get install -y git && read -r -p "Token de GitHub: " T && git clone "https://alvarogavilan:$T@github.com/alvarogavilan/betpro-ai" /opt/betpro-ai && bash /opt/betpro-ai/radar-betfair/instalar.sh
```

2. En Termius, **toca la pantalla negra** → mantén pulsado → **Paste / Pegar** → pulsa **Intro** (↵).
3. Espera. Saldrán muchas líneas; es normal. Luego te irá preguntando cosas. Responde así:

| Te pregunta | Qué haces |
|---|---|
| `Token de GitHub:` | Pega tu **GITHUB** de la nota → Intro |
| `Usuario de Betfair:` | Escribe tu usuario de Betfair → Intro |
| `Contraseña de Betfair (no se verá al escribir):` | Escribe tu contraseña de Betfair → Intro. **No verás nada mientras escribes: es normal.** |
| `Token del bot de Telegram (no se verá…):` | Pega tu **TELEGRAM** → Intro (tampoco se verá) |
| `Abre tu bot… envíale la palabra: hola` | Ve a Telegram, abre tu bot, escribe `hola` y envíalo. Vuelve a Termius y pulsa Intro |
| `Este bot está conectado al BetPro antiguo… ¿Lo desconecto…? (s/n)` | Escribe `s` → Intro. Luego vuelve a enviar `hola` al bot y pulsa Intro. (Solo sale si el bot seguía enlazado al sistema antiguo.) |
| `¿Quieres los avisos también en tu canal de Telegram? (s/n)` | Escribe **`n`** → Intro. Así los avisos llegan **solo a ti** y tus suscriptores no ven nada. (Más adelante, para enviarlos también al canal: `sudo bash /opt/betpro-ai/radar-betfair/instalar.sh --reconfigurar`, contesta `s` y publica `radar` en el canal.) |
| `Importe fijo por aviso… [50]:` | Pulsa Intro para 50 €, o escribe otro número (por ejemplo `100`) → Intro |

4. Al final verás:

```
✅ Listo. Te llegará a Telegram: «Radar BetPro en marcha».
Panel (guárdalo en favoritos): http://...
```

5. Copia ese enlace del **Panel** en tu nota. Ábrelo en Safari y guárdalo en favoritos.

✅ **Terminado.** En Telegram te llega **"✅ Radar BetPro en marcha"**. Ya puedes cerrar Termius: el radar sigue funcionando solo.

---

## 📲 Qué vas a recibir

- **⚽ LIVE GOLES**: partido, minuto, mercado (gol en 1ª parte o en el partido), cuota de Betfair, probabilidad y enlace. Solo llega si la cuota es de **1.50 o más** y la probabilidad es del **75 % o más**, así que puede pasar un rato largo sin avisos. Es normal.
- **💱 ARBITRAJE**: siempre pone **"no es un aviso de goles"**. Te dice cuánto poner en cada resultado para ganar pase lo que pase. Hay que hacerlo rápido.
- **📒 Resumen del día** a las 23:00: avisos, aciertos y beneficio.

**Cómo apostar un aviso:** abre Bet365 (o el enlace de Betfair) y busca ese partido y mercado. Si la cuota sigue igual o más alta, apuesta tu importe. Si ha bajado, no entres.

Todo lo demás es automático: se reinicia si falla, arranca solo si se reinicia el servidor y se actualiza cada noche.

---

## 📸 Analizador de capturas (para ligas que el radar no vea)

Ábrelo en el iPhone y guárdalo en favoritos: **https://claude.ai/artifact/JZaTQXBkEjFDxYc4B84a6w**

1. En Bet365 abre el partido con **Estadísticas** y la tabla de cuotas a la vista y haz una captura.
2. En el Analizador: elige la captura → **Leer captura**.
3. Te da **ENTRA / ESPERA / NO**, el porcentaje y la cuota mínima, y te enseña lo que dice la **biblioteca** de esos equipos: posición, goles por partido y % de partidos con más de 2,5.
4. Si entras, pulsa **Apuntar**. Al acabar, marca **Ganada** o **Perdida**: verás tu acierto y tu beneficio **por liga**.

## 🔥 Activar la opción B (estadísticas en directo) cuando quieras

Con la opción B el radar ve remates, remates a puerta y córners en directo, y te avisa también de partidos que **no están en Betfair** ("⚽ LIVE GOLES · RITMO: entra si Bet365 paga X o más").

1. Crea una cuenta en **https://dashboard.api-football.com/register** y contrata el plan **Pro** (unos 18 € al mes). Copia tu **API Key** desde el panel.
2. En Termius pega: `sudo nano /opt/betpro-ai/radar-betfair/.env`
3. Baja al final del archivo y añade esta línea con tu clave:
   `API_FOOTBALL_KEY="tu_clave"`
4. Guarda (**Ctrl+O**, Intro, **Ctrl+X**) y pega: `sudo systemctl restart betpro-radar`

En el panel verás "Estadísticas en directo (opción B): activadas". Para desactivarla, borra esa línea y reinicia igual.

## 🆘 Si algo sale mal

| Qué ves | Qué hacer |
|---|---|
| Termius no conecta | Revisa la IP y la contraseña del paso 3. Espera 5 minutos si el servidor es nuevo. |
| `Authentication failed` o `could not read Username` al pegar el comando | El token de GitHub está mal o no tiene permiso sobre `betpro-ai`. Repite el paso 2 y vuelve a pegar el comando del paso 5. |
| `fatal: destination path '/opt/betpro-ai' already exists` | Ya se descargó antes. Pega solo: `bash /opt/betpro-ai/radar-betfair/instalar.sh` |
| `Usuario o contraseña incorrectos` | Revisa tu usuario y contraseña de Betfair; te lo vuelve a preguntar. |
| `No he podido crearla solo` (la clave de Betfair) | Pega en Termius `journalctl -u betpro-radar -n 30 --no-pager` y manda captura a Claude. |
| No llega "Radar BetPro en marcha" | Comprueba que pulsaste **Iniciar** en tu bot (paso 1.6). Luego en Termius: `sudo bash /opt/betpro-ai/radar-betfair/instalar.sh --reconfigurar` |
| El panel web no abre | Haz el punto 7 del paso 3 (puerto 8080). Los avisos de Telegram funcionan igual sin el panel. |

## 🔧 Cambiar el importe o las cuotas (opcional)

En Termius, pega:

```
sudo nano /opt/betpro-ai/radar-betfair/.env
```

Cambia el número que quieras (por ejemplo `GOLES_IMPORTE="100"`). Para guardar: **Ctrl+O**, Intro y **Ctrl+X** (en Termius, la tecla Ctrl está en la barra sobre el teclado). Luego pega:

```
sudo systemctl restart betpro-radar
```
