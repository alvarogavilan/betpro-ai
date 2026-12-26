# Pestaña «Comprobar» de la app
El usuario sube una captura de Bet365 y la app le dice probabilidad, cuándo falla y cuota mínima.
- `modelo.py`: goles por equipo y liga (143.914 partidos), reparto por minuto y corrección por lo ya marcado. Ajuste hasta 30/06/2025; comprobado después (`salida_modelo.txt`: previsto→real por tramos). Escribe `comprobar.json`.
- `remates.py`: lo que añaden los remates (StatsBomb). Muy poco: +6 % de ritmo por desviación típica, y ese es el peso que usa la app.
- `pestana.html/.css/.js` + `montar.py comprobar.json`: meten la pestaña en `../app/plan_app.html` (se puede repetir).
- La captura la lee Claude con la cuenta del usuario (capacidad `sample` con imágenes y búsqueda web).
- Cuota mínima = 1,10 / probabilidad: ~6 % de margen de la casa en directo más nuestro error. **No está probado que gane dinero en directo**; por eso no es un pick aprobado.
- Datos: `biblioteca-viva.yml` los pone al día (release `biblioteca-datos`, `comprobar.json`).
