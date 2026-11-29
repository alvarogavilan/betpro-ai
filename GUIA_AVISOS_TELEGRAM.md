# Guía: activar los avisos en directo por Telegram

Tiempo: unos 10 minutos, desde el iPhone. Todo es **gratis** y nada pide tarjeta.

Al final tendrás 3 claves guardadas en GitHub. Con ellas, cada 15 minutos (de 10:00 a 23:45) se revisan todos los partidos en directo del mundo y te llega un Telegram cuando uno cumple el método de gol en la 1ª parte.

> ⚠️ **No pegues ninguna clave en el chat con Claude.** Solo en GitHub (Parte 3).
> Mientras tanto, guárdalas en una nota del iPhone y **bórrala al terminar**.

---

## ✅ Lista rápida

- [ ] Parte 1: token del bot de Telegram
- [ ] Parte 1: tu chat id
- [ ] Parte 2: clave de API-Football
- [ ] Parte 3: las 3 claves guardadas en GitHub
- [ ] Parte 4: decirle a Claude «claves puestas»

---

## Parte 1 · Crear tu bot de Telegram (3 minutos)

1. Abre **Telegram**.
2. En el buscador (arriba) escribe **BotFather**. Entra en el que tiene la **marca azul ✔️**.
3. Pulsa **INICIAR** (abajo).
4. Escribe y envía: `/newbot`
5. Te pide un **nombre** para el bot. Escribe: `Avisos BetPro` y envía.
6. Te pide un **nombre de usuario** que **termine en `bot`**. Escribe por ejemplo: `avisos_betpro_alvaro_bot` y envía.
   - Si te dice que ya existe, prueba con otro: `avisos_betpro_ag_bot`, `betpro_alertas_2026_bot`…
7. BotFather te responde «Done! Congratulations…». En ese mensaje hay una línea larga así:
   `123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`
   👉 **Ese es el TOKEN.** Mantén el dedo encima → **Copiar** → pégalo en una nota como:
   `TOKEN = 123456789:AAH...`
8. En ese mismo mensaje hay un enlace **t.me/avisos_betpro_...** (el nombre que elegiste). **Púlsalo**.
9. Se abre tu bot. Pulsa **INICIAR** y escríbele `hola`.
   ❗ Si te saltas este paso, el bot no podrá escribirte.
10. Vuelve al buscador de Telegram y escribe **userinfobot**. Entra en el que se llama **@userinfobot**.
11. Pulsa **INICIAR**. Te contesta con varios datos; uno dice **Id: 123456789** (solo números).
    👉 **Ese es tu CHAT ID.** Cópialo en la nota como:
    `CHAT ID = 123456789`

---

## Parte 2 · Clave gratuita de API-Football (3 minutos)

1. En **Safari** abre: **https://dashboard.api-football.com/register**
2. Escribe tu **correo** y una **contraseña** y pulsa **Register** (o **Sign up**).
3. Ve a tu **correo**, abre el mensaje de API-Football y pulsa el enlace para **confirmar la cuenta**.
4. Vuelve a **https://dashboard.api-football.com** y entra con tu correo y contraseña.
5. Abre el menú (☰ arriba a la izquierda si estás en el móvil) → **Account** → **My Access**.
6. Verás **API-KEY** con una cadena de letras y números.
   👉 Cópiala en la nota como:
   `API-FOOTBALL = abcd1234...`
7. Comprueba que en **Subscription** pone **Free** (100 consultas al día). Así nunca habrá cobro.

---

## Parte 3 · Guardar las 3 claves en GitHub (4 minutos)

Se hace 3 veces lo mismo, una por clave.

### Clave 1 de 3
1. En Safari abre: **https://github.com/alvarogavilan/betpro-ai/settings/secrets/actions/new**
   - Si te pide iniciar sesión, entra con tu cuenta de GitHub (alvarogavilan).
2. En **Name** escribe exactamente: `BETPRO_API_FOOTBALL_KEY`
3. En **Secret** pega tu **clave de API-Football** (Parte 2).
4. Pulsa **Add secret** (botón verde).

### Clave 2 de 3
1. Vuelve a abrir: **https://github.com/alvarogavilan/betpro-ai/settings/secrets/actions/new**
2. **Name:** `BETPRO_ALERT_BOT_TOKEN`
3. **Secret:** pega el **TOKEN** del bot (Parte 1, paso 7). Es el que tiene `:` en medio.
4. **Add secret**.

### Clave 3 de 3
1. Vuelve a abrir: **https://github.com/alvarogavilan/betpro-ai/settings/secrets/actions/new**
2. **Name:** `BETPRO_ALERT_CHAT_ID`
3. **Secret:** pega tu **CHAT ID** (Parte 1, paso 11). Solo números.
4. **Add secret**.

### Comprobación
Abre **https://github.com/alvarogavilan/betpro-ai/settings/secrets/actions**. En **Repository secrets** deben aparecer estos 3 nombres (los valores no se ven, es normal):

- `BETPRO_API_FOOTBALL_KEY`
- `BETPRO_ALERT_BOT_TOKEN`
- `BETPRO_ALERT_CHAT_ID`

❗ Los nombres tienen que ser **exactamente** esos: en mayúsculas, con guiones bajos `_` y sin espacios.
Si te equivocas en uno, pulsa sobre él → **Remove** y créalo de nuevo.

---

## Parte 4 · Avisar a Claude

1. Escribe en el chat: **«claves puestas»**.
2. Claude lanza una prueba y lo comprueba.
3. Si todo va bien, enciende los avisos **cada 15 minutos de 10:00 a 23:45**.
4. **Borra la nota** del iPhone donde copiaste las claves.

---

## Cómo será un aviso

> ⚽ **GOL 1ª PARTE · método probado**
> Netherlands - Tweede Divisie
> **De Treffers – Quick Boys** · min 11 · 0-0
> Probabilidad 76 % (liga 72 % · estos equipos 74 % en 180 partidos · racha 95 %)
> Remates 6 (2 a puerta) ✅
> 👉 Entra en Bet365 «1ª mitad – Más de 0.5» si paga **≥ 1.44** (mejor 1.50). No entres por debajo de 1.40.

Qué hacer al recibirlo:
1. Abre el partido en Bet365 → mercado **«1ª mitad – Goles»** → **Más de 0.5**.
2. Si sigue **0-0** y la cuota es **1.44 o más**, apuesta.
3. Si quieres confirmación extra, haz captura de sus **Estadísticas** y pásala por la app: el comité te dirá «Entra», «Espera» o «No entres».

**Cuánto apostar:** el **10–15 % de tu banca** en cada apuesta (con 400 €: 40–60 €). Cuando la banca crezca, la apuesta crece sola. Nunca dobles para recuperar.

---

## Si algo falla

| Problema | Solución |
|---|---|
| BotFather dice que el usuario ya existe | Prueba otro nombre que termine en `bot`. |
| No encuentro **My Access** en API-Football | Entra en el dashboard desde el ordenador o gira el móvil; está en el menú **Account**. |
| GitHub no muestra la página de secrets | Comprueba que has iniciado sesión con **alvarogavilan**; abre el enlace otra vez. |
| No me llega ningún Telegram | ¿Escribiste «hola» a tu bot (Parte 1, paso 9)? Sin eso no puede escribirte. Puede que tampoco haya ningún partido que cumpla el método en ese momento. |
| Me equivoqué en una clave | En la página de secrets, pulsa la clave → **Update** y pega el valor correcto. |

Si te atascas en cualquier paso, manda a Claude una **captura de esa pantalla** (tapando cualquier clave que se vea).
