# Guía definitiva · Lo único que te falta

La app ya funciona. Para que **te llegue un Telegram en el momento de apostar** faltan solo **3 claves**.
Tiempo: **10 minutos**, desde el iPhone. Todo **gratis**.

> ⚠️ Las claves **NO** se pegan en el chat con Claude. Solo en GitHub (Paso 3).
> Mientras tanto, cópialas en una **nota del iPhone** y bórrala al terminar.

---

## ✅ Lista

- [ ] Paso 1 · Clave A: **TOKEN** del bot de Telegram
- [ ] Paso 1 · Clave B: tu **CHAT ID**
- [ ] Paso 2 · Clave C: **API-KEY** de API-Football
- [ ] Paso 3 · Guardar las 3 en GitHub
- [ ] Paso 4 · Escribir a Claude «claves puestas»

---

## Paso 1 · Telegram (4 minutos)

**Clave A: TOKEN**
1. Abre **Telegram**.
2. Arriba, en el buscador, escribe `BotFather`. Entra en el que tiene la **marca azul ✔️**.
3. Pulsa **INICIAR**.
4. Escribe `/newbot` y envía.
5. Te pide un nombre: escribe `Avisos BetPro` y envía.
6. Te pide un usuario que **termine en bot**: escribe `avisos_betpro_ag_bot` y envía.
   (Si dice que ya existe, prueba `betpro_avisos_2026_bot` o cualquier otro que acabe en `bot`.)
7. BotFather contesta «Done! Congratulations…». Busca una línea larga así:
   `123456789:AAH...`
   👉 **Ese es el TOKEN.** Mantén el dedo encima → **Copiar** → pégalo en la nota: `TOKEN = ...`
8. En ese mismo mensaje pulsa el enlace **t.me/avisos_betpro_ag_bot** (el tuyo).
9. Pulsa **INICIAR** y escríbele `hola`. ❗ **Sin este paso el bot no puede escribirte.**

**Clave B: CHAT ID**

10. En el buscador de Telegram escribe `userinfobot` y entra en **@userinfobot**.
11. Pulsa **INICIAR**. Te responde con varios datos; uno es **Id: 123456789** (solo números).
    👉 **Ese es tu CHAT ID.** Cópialo en la nota: `CHAT ID = ...`

---

## Paso 2 · API-Football (3 minutos)

**Clave C: API-KEY**
1. En **Safari** abre: [https://dashboard.api-football.com/register](https://dashboard.api-football.com/register)
2. Pon tu **correo** y una **contraseña** → **Register**.
3. Abre tu **correo** y pulsa el enlace de confirmación de API-Football.
4. Entra en [https://dashboard.api-football.com](https://dashboard.api-football.com) con tu correo y contraseña.
5. Menú **☰** (arriba a la izquierda) → **Account** → **My Access**.
6. Copia la **API-KEY** (letras y números) en la nota: `API = ...`
7. Comprueba que en **Subscription** pone **Free**. Así nunca te cobrarán nada.

---

## Paso 3 · Guardar las 3 claves en GitHub (3 minutos)

Se repite **3 veces** lo mismo, una por clave. Abre en Safari:

👉 [https://github.com/alvarogavilan/betpro-ai/settings/secrets/actions/new](https://github.com/alvarogavilan/betpro-ai/settings/secrets/actions/new)

(Si pide iniciar sesión, entra con tu cuenta **alvarogavilan**.)

| Vez | En **Name** escribe exactamente | En **Secret** pega | Luego |
|---|---|---|---|
| 1ª | `BETPRO_API_FOOTBALL_KEY` | la **API-KEY** (Paso 2) | **Add secret** |
| 2ª | `BETPRO_ALERT_BOT_TOKEN` | el **TOKEN** (el que tiene `:`) | **Add secret** |
| 3ª | `BETPRO_ALERT_CHAT_ID` | el **CHAT ID** (solo números) | **Add secret** |

Después de cada **Add secret**, vuelve a abrir el mismo enlace para la siguiente.

**Comprobación:** abre [https://github.com/alvarogavilan/betpro-ai/settings/secrets/actions](https://github.com/alvarogavilan/betpro-ai/settings/secrets/actions). Deben salir los **3 nombres** en *Repository secrets* (los valores no se ven, es normal).
❗ Los nombres deben ser **exactos**: mayúsculas, guiones bajos `_`, sin espacios. Si uno está mal: púlsalo → **Remove** y créalo otra vez.

---

## Paso 4 · Avisar a Claude (10 segundos)

1. Escribe en el chat: **claves puestas**
2. Claude lanza una prueba y comprueba que te llega el Telegram.
3. Si va bien, los avisos quedan **encendidos cada 15 minutos de 10:00 a 23:45**.
4. **Borra la nota** del iPhone con las claves.

---

## Cuando te llegue un aviso

> ⚽ **GOL 1ª PARTE · método probado**
> Partido · minuto · 0-0 · probabilidad
> 👉 Entra en Bet365 «1ª mitad – Más de 0.5» si paga **≥ 1.50**.

1. Abre el partido en **Bet365** → **1ª mitad – Goles** → **Más de 0.5**.
2. ¿Sigue **0-0** y paga **1.50 o más**? → **Apuesta**. Si paga menos → **no entres**.
3. Apuesta **20–40 €** (5–10 % de tu banca). **Nunca dobles** para recuperar.

---

## Si algo falla

| Problema | Solución |
|---|---|
| El usuario del bot ya existe | Prueba otro que acabe en `bot`. |
| No encuentro **My Access** | Gira el móvil o entra desde el ordenador: está en **Account**. |
| GitHub no abre la página | Comprueba que has iniciado sesión con **alvarogavilan** y abre el enlace otra vez. |
| No me llega ningún Telegram | ¿Escribiste `hola` a tu bot (Paso 1, punto 9)? Puede que tampoco haya partidos que cumplan el método en ese momento. |
| Me equivoqué en una clave | En la página de secrets pulsa la clave → **Update** y pega el valor correcto. |

Si te atascas, manda a Claude una **captura de esa pantalla** (tapando cualquier clave).
