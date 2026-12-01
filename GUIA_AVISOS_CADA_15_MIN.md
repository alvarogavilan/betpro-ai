# Guía · Que los avisos se revisen solos cada 15 minutos

**Por qué hace falta:** los avisos funcionan (ya te llegó el Telegram de prueba), pero **GitHub no está lanzando las revisiones programadas en tu repositorio**. Desde agosto no se ha ejecutado ninguna tarea programada allí. La solución gratuita es que un servicio externo, **cron-job.org**, le diga a GitHub «revisa ahora» cada 15 minutos.

Tiempo: **10 minutos**. Gratis y sin tarjeta.

> ⚠️ El token de GitHub del Paso 1 **NO** se pega en el chat con Claude. Solo en cron-job.org (Paso 3).

---

## Paso 1 · Crear un token de GitHub con permiso SOLO para lanzar los avisos (4 min)

1. En Safari abre: [https://github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new)
   (si pide iniciar sesión, entra con **alvarogavilan**).
2. **Token name:** `cron avisos betpro`
3. **Expiration:** elige **Custom** y pon una fecha dentro de **1 año** (o la más larga que te deje).
4. **Repository access:** marca **Only select repositories** → elige **alvarogavilan/betpro-ai**.
5. **Permissions** → **Repository permissions** → busca **Actions** → cámbialo a **Read and write**.
   (No toques nada más: así el token solo puede lanzar los avisos.)
6. Abajo pulsa **Generate token** → confirma.
7. Copia el token que aparece (empieza por `github_pat_...`). **Solo se ve una vez**: pégalo en una nota del iPhone.

---

## Paso 2 · Crear la cuenta en cron-job.org (2 min)

1. Abre: [https://console.cron-job.org/signup](https://console.cron-job.org/signup)
2. Regístrate con tu correo y confirma el correo que te envían.
3. Entra en [https://console.cron-job.org](https://console.cron-job.org)

---

## Paso 3 · Crear la tarea (4 min)

1. Pulsa **CREATE CRONJOB** (o «Create cronjob»).
2. Pestaña **COMMON**:
   - **Title:** `Avisos BetPro`
   - **URL:** copia exactamente esta línea:
     `https://api.github.com/repos/alvarogavilan/betpro-ai/actions/workflows/alertas-gol-1t.yml/dispatches`
   - **Execution schedule:** elige **Every 15 minutes**.
     Si te deja elegir horas (opción *Custom*), marca de **10 a 23** en hora de España.
   - Zona horaria (**Time zone**): `Europe/Madrid`.
3. Pestaña **ADVANCED**:
   - **Request method:** `POST`
   - **Headers** → **Add**, añade estos 3 (nombre a la izquierda, valor a la derecha):

     | Key | Value |
     |---|---|
     | `Authorization` | `Bearer ` + tu token (escribe `Bearer`, un espacio y pega el `github_pat_...`) |
     | `Accept` | `application/vnd.github+json` |
     | `User-Agent` | `cron-job-betpro` |

   - **Request body:** copia exactamente:
     `{"ref":"main"}`
4. Pulsa **CREATE** (o **SAVE**).
5. En la lista, junto a tu tarea, pulsa **TEST RUN** (o el ▶︎). Debe salir **204** (eso es «correcto»).
   - Si sale **401**: el token está mal copiado → repite el Paso 1 y pega el nuevo en `Authorization`.
   - Si sale **403** o **404**: el permiso **Actions: Read and write** o el repositorio elegido no son los correctos.
6. **Borra la nota** del iPhone con el token.

---

## Paso 4 · Avisar a Claude

Escribe **«cron puesto»**. Claude comprobará que las revisiones llegan cada 15 minutos.

---

## Qué pasará después

- Cada 15 minutos se revisan todos los partidos en directo.
- **Solo te llega un Telegram cuando haya que entrar** (no recibirás mensajes de «todo bien» cada 15 minutos).
- Al recibirlo: Bet365 → **1ª mitad – Más de 0.5** → solo si sigue **0-0** y paga **1.50 o más**, 20–40 €.

**Consumo:** unas 56 revisiones al día; la clave gratuita de API-Football permite 100 consultas al día, así que va sobrada.
