# Avisos NBA gratis en tu Telegram — guía para iPhone

Con esto recibirás **cada mañana (hacia las 08:30)** en el mismo Telegram de los avisos de gol:

- 🏀 Los **2 mejores picks NBA del día** (Más/Menos puntos o hándicap), con la línea exacta y la cuota mínima para entrar en Bet365.
- 📊 El **balance de ayer** y el acumulado (de momento en papel: 1 unidad por pick, sin dinero real).

Es **gratis**: usa el plan gratuito de The Odds API (500 créditos al mes; el sistema gasta unos 120).

Solo tienes que hacer **2 cosas** (unos 5 minutos). Hazlo desde Safari en el iPhone.

---

## Paso 1 · Sacar tu clave gratis de The Odds API

1. Abre este enlace: **[the-odds-api.com/#get-access](https://the-odds-api.com/#get-access)**
2. En el plan **«Starter» (FREE, 500 requests/month)** pulsa **«Start»** o **«Get API Key»**.
3. Escribe tu **nombre** y tu **email** y acepta. No piden tarjeta.
4. Abre el **correo** que te llega de The Odds API (mira también en «Spam» / «Promociones»).
5. En el correo verás tu **API key**: una tira de unas 32 letras y números, por ejemplo `a1b2c3d4e5f6...` (la tuya será distinta).
6. **Mantén el dedo** sobre la clave → **Seleccionar** → ajusta para que quede seleccionada entera → **Copiar**.

> ⚠️ **Nunca pegues la clave en el chat con Claude** ni se la mandes a nadie. Solo va en GitHub (paso 2).

---

## Paso 2 · Guardar la clave en GitHub (secreto)

1. Abre este enlace (entra con tu cuenta de GitHub si te lo pide):
   **[github.com/alvarogavilan/betpro-ai/settings/secrets/actions/new](https://github.com/alvarogavilan/betpro-ai/settings/secrets/actions/new)**
2. En **«Name»** escribe exactamente (mejor cópialo de aquí):

   ```
   BETPRO_ODDS_API_KEY
   ```

3. En **«Secret»** mantén el dedo → **Pegar** (la clave del paso 1). No pasa nada si se cuela un espacio o un salto de línea: el sistema lo limpia.
4. Pulsa el botón verde **«Add secret»**.
5. Debe aparecer `BETPRO_ODDS_API_KEY` en la lista de secretos. ✅

> Si en el iPhone la página de GitHub se ve rara, pulsa **«aA»** en la barra de Safari → **«Solicitar sitio web de escritorio»**.

---

## Paso 3 · Avisar a Claude

Escribe a Claude solo esto:

> **clave NBA puesta**

Claude lanzará una prueba que **no gasta créditos** y te llegará a Telegram:

> ✅ Avisos NBA conectados · quedan 500 créditos

A partir de ahí, todo es automático.

---

## Cómo leer un aviso

> 🏀 NBA · Más de 221,5 puntos en Boston Celtics–New York Knicks (mié 03/12 01:30 hora España)
> Entra si Bet365 ofrece la línea 221,5 o mejor (221 o menos) con cuota ≥ 1,87. Si no, no entres.
> Motivo: el modelo prevé que el total suba ~1,4 pts antes del partido…
> Stake: 1 unidad (prueba en papel).

- **«o mejor»**: en *Más de* te vale la misma línea o una **más baja**; en *Menos de*, la misma o una **más alta**; en hándicap, la misma o **más puntos a tu favor**.
- Si Bet365 ya no da esa línea o la cuota es menor de **1,87**, **no entres**: la ventaja está justo en coger la línea pronto.
- Ahora mismo es una **prueba en papel**: el sistema lleva la cuenta solo. No hace falta apostar.

## Preguntas rápidas

- **¿Me puede cobrar algo?** No. El plan gratis no pide tarjeta; si se acabaran los créditos del mes, los avisos se **pausan solos** (te llega «⏸️ Avisos NBA en pausa») y vuelven el mes siguiente.
- **¿Y si me equivoco al pegar la clave?** Te llegará «❌ … rechaza la clave». Repite el paso 2 con el mismo nombre (`BETPRO_ODDS_API_KEY`): GitHub te deja actualizarla en **[la lista de secretos](https://github.com/alvarogavilan/betpro-ai/settings/secrets/actions)** → lápiz ✏️ junto al nombre.
- **¿Algún día no llega nada?** Puede ser que ese día ningún partido tenga ventaja (el sistema solo avisa si la ventaja estimada es positiva) o que no haya NBA.
