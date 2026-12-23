# Modelo único de todos los deportes (escrito el 23/12/2026 ANTES de mirar resultados)
**Datos.** Release `poly-patrones`: estado del mercado en cada foto (de −24 h a +5 h) y primera compra real posterior. Coste = precio + 0,01 + comisión.
**Modelo.** LightGBM que parte del precio pagado (logit) y aprende solo la corrección. Rasgos: deporte, competición, mercado, lado, línea, minuto, hora, día, precio, movimientos,
flujo de dinero y volumen hasta la foto. Prohibido: volumen final y cualquier dato posterior a la compra.
**Fases por fecha de inicio.** ENTRENO 50 % · ELEGIR 25 % (parada temprana en su 1.ª mitad; umbral y perfil en la 2.ª) · CIEGO 25 %, abierto una vez.
**Apuestas.** Una por partido: la primera foto en la que el valor previsto (prob./coste − 1) llega al umbral. Umbrales 2, 4, 6, 10 y 15 %. Perfiles: «todo» y «pocos fallos» (precio ≥ 0,70).
Para cada perfil se elige el umbral con mayor z en ELEGIR (n ≥ 200).
**Aprueba** si CIEGO: ROI > 0, z > 1,96 (dos perfiles), n ≥ 200 y sigue > 0 pagando 2 céntimos más.
