# NFL: viento calibrado por estadio (25/12/2026, escrito antes de mirar resultados)
**Idea.** La regla usa el viento que da Open-Meteo para la zona. En el campo sopla distinto según el estadio. Con ERA5 y el viento medido se aprende la corrección de cada estadio, solo con temporadas anteriores, y se aplica la misma regla («Menos» con ≥10 mph) al viento corregido.
**Fases.** ENTRENO 2009-15 · ELEGIR 2016-20 · CIEGO 2021-26 (previsión archivada desde 2022, ERA5 en 2021). Cuota 1,87, línea de cierre.
**Una familia, tres variantes:** viento corregido ≥ 9, 10 y 11 mph. Se elige en ELEGIR (z máximo con ENTRENO > 0). Aprueba si CIEGO z ≥ 1,65 **y** supera a la regla vigente (previsión sin corregir ≥10) en los mismos años.
**Segunda familia (acuerdo):** apostar solo si el viento sin corregir y el corregido dan ≥10; y «solo uno de los dos», para ver dónde está la ganancia. Descriptivo.
**Tamaño de la apuesta.** Simulación con la tasa de acierto encogida (57 % a 1,87): probabilidad de quedarse sin saldo con 25/50/100 € para varios saldos.
