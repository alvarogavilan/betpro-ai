# Backtest de goles — julio a noviembre 2026

Fecha: 2026-11-28. Script: `scripts/backtest-goles/backtest_goles.py`. Resultados: `scripts/backtest-goles/resultados-2026-07-01_2026-11-25.json`.

## Método

- 18.004 partidos de 22 ligas europeas (3 temporadas), datos gratuitos de football-data.co.uk.
- Walk-forward: cada partido se decide solo con lo anterior a su fecha (últimos 40 partidos de cada equipo, mínimo 20, goles por mitad, % de partidos con gol en cada mitad, cara a cara y cuotas prepartido Más/Menos 2.5). El resultado se mira después, solo para puntuar.
- Parámetros ajustados solo con partidos anteriores al 2026-07-01 (10.747). Test: 2.377 partidos del 2026-07-01 al 2026-11-25.
- Mercado A: gol en la 1ª parte (prepartido). Mercado B: 0-0 al descanso → gol en la 2ª parte.
- No hay cuotas históricas de estos mercados en datos gratuitos: la cuota de Bet365 se estima con las cuotas prepartido y un margen del 6 %. Los % de acierto son reales; los beneficios son estimados.
- No incluye estadísticas en directo (tiros, ataques): no existen gratis en histórico.

## Resultados

| | Apuestas | Acierto | Acierto necesario | ROI estimado | Peor racha |
|---|---|---|---|---|---|
| A, cuotas 1.40–1.60 | 35 | 71,4 % | 69,4 % | +2,7 % | 2 fallos |
| A, todas las cuotas con valor | 204 | 72,1 % | 74,9 % | −4,4 % | 5 fallos |
| B, cuotas 1.40–1.60 | 2 | 100 % | 69,7 % | (muestra inútil) | 0 |
| B, todas las cuotas con valor | 23 | 69,6 % | 78,2 % | −10,6 % | 2 fallos |

Error de predicción (Brier, menor es mejor) en el test:

| | Modelo con historial | Solo cuotas del mercado | Media de la liga |
|---|---|---|---|
| A | 0,1989 | 0,1971 | 0,1996 |
| B | 0,1547 | 0,1534 | 0,1544 |

## Conclusiones

1. Estudiar 40 partidos por equipo y el cara a cara **no predice mejor que las cuotas prepartido**. El mercado ya incorpora ese historial.
2. Los % altos no evitan fallos: en el tramo del 80–85 % falló 1 de cada 5. A cuota 1.25 hace falta acertar el 80 % solo para no perder.
3. Con cuotas de 1.40–1.60 en estos mercados casi no hay partidos prepartido (35 en 5 meses en 22 ligas). El +2,7 % sobre 35 apuestas es ruido estadístico.
4. Tras 0-0 al descanso, la 2ª parte tuvo gol en el 80 % de los casos, pero la cuota habitual (~1.20–1.30) ya lo descuenta.
5. Si existe ventaja, tendría que venir del directo (estadísticas en vivo y cuotas que tardan en moverse). Eso solo se puede medir hacia delante, registrando cada aviso con la cuota real de ese momento.
