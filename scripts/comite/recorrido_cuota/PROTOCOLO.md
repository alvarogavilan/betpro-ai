# Comprar a cuota alta con días de antelación y cerrar antes del final (1/01/2027, escrito ANTES de mirar precios)
Idea del dueño del proyecto: entrar a cuota 20-30 varios días antes y retirar cuando la cuota ha bajado, sin esperar al resultado.
**Lo que hay que separar.** Si el precio es justo, una cuota 25 dobla su valor menos de la mitad de las veces y el resto se va a cero: las que suben se ven, las que mueren no. Solo hay ventaja si suben MÁS de lo que toca o si se sabe cuáles.

**Datos.** A) Kalshi, todos los mercados deportivos liquidados que duraron ≥ 5 días, con precio diario de compra y de venta. B) Polymarket, operaciones reales de 4.092 futuros (repetición independiente). C) Polymarket, fotos de partidos de −24 h al final. D) Fútbol: cuota previa y de cierre de Bet365.
**Entrada:** al precio de venta ajeno (se paga la horquilla), al cierre del día, un mercado una sola vez por regla. Se descarta si la horquilla supera el 40 % del precio o no hay volumen.
**Salida:** desde el día SIGUIENTE, orden puesta a 1,5×, 2× o 3× que se cumple si el precio de compra ajeno llega ahí; o vender a los 3, 7 o 30 días; o esperar al final. Si no llega, cobra lo que toque al liquidar.
**Costes:** comisión de Kalshi en la entrada y en la salida. Además se da el resultado a precio medio y sin costes: si ahí no gana, no gana en ninguna casa.
**Variantes:** tipo (golf, tenis, campeón de liga EE. UU., fútbol, motor, premios, universitario, esports, partidos, otros, todos) × precio de entrada (2-4, 4-7, 7-12, 12-20 céntimos; es decir cuotas 25-50, 14-25, 8-14, 5-8) × días hasta el final (3-7, 7-30, 30-90, más de 90) × salida (7) × condición (ninguna; subió ≥ 20 % en 7 días; bajó ≥ 20 % en 7 días).
**Fases por fecha de cierre del evento:** ENTRENO 50 %, ELEGIR 25 %, CIEGO 25 %. Un evento (todos sus candidatos) cuenta como un solo bloque para el error.
Pasa a CIEGO: ROI > 0 con z > 1 en ENTRENO y en ELEGIR, ≥ 30 eventos y ≥ 100 entradas en cada una. **Aprueba:** CIEGO ROI ≥ 5 %, z ≥ 2, significativa al 10 % tras corregir por el número de candidatas, positiva sin su mejor evento, y mismo signo en Polymarket.
**Control:** la misma cuenta vendiendo al azar de día. **Para jugarlo** haría falta además que Bet365 o Betfair ofrezcan el mercado y el cierre.
