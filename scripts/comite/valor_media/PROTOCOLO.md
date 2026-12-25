# Valor de Bet365 contra la media del mercado, sin clave (25/12/2026, escrito antes de mirar)
**Idea:** apostar cuando Bet365 paga más que el precio justo. El precio justo sale de la media de las casas, que está en el `fixtures.csv` gratuito de football-data antes del partido. Así se puede usar hoy.
**Precio justo:** cuotas medias sin margen (método de potencia). EV = cuota de Bet365 × probabilidad justa − 1. Todo con cuotas previas recogidas a la vez, nunca con el cierre.
**Mercados:** 1X2 (cuota ≤ 7), más/menos 2,5 y hándicap asiático. Cada uno por separado.
**Fases:** 1X2: ENTRENO hasta 06/2015, ELEGIR hasta 06/2020, CIEGO desde 07/2020. Goles y hándicap (hay cuota de Bet365 desde 07/2019): ENTRENO hasta 06/2021, ELEGIR hasta 06/2023, CIEGO desde 07/2023.
**Umbral de EV:** 0, 1, 2, 3, 4, 5, 7 %. Se elige por mercado el de más beneficio en ENTRENO+ELEGIR con ROI > 0 en las dos y al menos 100 apuestas; se mira UNA vez en el CIEGO. Son 3 pruebas.
**Aprueba:** CIEGO ROI > 0 con z > 1,65 y, además, ventaja sobre el precio justo del cierre > 0 (para que no sea suerte).
**Dudas a resolver si aprueba:** cuotas mal copiadas o ya movidas (¿sigue pagando Bet365 al cierre?), reparto por años y ligas, cuántas al mes, precio justo con Betfair en vez de la media.

# Segunda parte: valor en Betfair (escrita antes de mirar)
**Apuesta:** a favor en Betfair al precio previo (BFE), solo si 1/cuota suma entre 0,99 y 1,05. EV = neto con comisión × justa − 1, comisión 5 % (y 2 % informativo).
**Precio justo:** (a) media de casas sin margen; (b) solo la cuota de Bet365 sin margen. **Mercados:** 1X2 (cuota ≤ 7), goles 2,5, hándicap.
**Fases:** ELEGIR hasta 06/2025, CIEGO desde 07/2025. Umbral 0, 1, 2, 3, 5 %: el de más beneficio en ELEGIR con al menos 100 apuestas. 6 pruebas.
**Aprueba:** ELEGIR ROI > 0, CIEGO ROI > 0 con z > 2 (hay 6 pruebas) y ventaja > 0 contra el cierre justo de Betfair.
