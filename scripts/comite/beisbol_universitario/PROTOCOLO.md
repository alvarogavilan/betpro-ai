# Viento y calor en el béisbol universitario → total de carreras (26/12/2026; escrito antes de ver los datos)
Causa: como en la NFL, se juega al aire libre y la casa cuida poco estas líneas. Con viento hacia fuera la bola vuela más; hacia dentro, menos; con calor vuela más; con frío, menos.
Datos: ESPN (totales mayo 2023 - junio 2026), previsión archivada de Open-Meteo a la hora del partido (no el tiempo medido).
Orientación: los campos miran casi todos entre el norte y el este (regla: del plato al centro, hacia el ENE); sin plano de cada campo se usa 50° para todos. Componente hacia fuera = velocidad × cos(dirección hacia la que sopla − 50°).
**Apuestas** (total de cierre o el único que haya; cuota real entre 1,6 y 2,3, si no 1,87):
1. Viento hacia fuera ≥ 10 mph → Más. 2. Hacia dentro ≥ 10 → Menos. 3. Viento ≥ 15 en cualquier dirección → Más y 4. → Menos. 5. ≥ 29 °C → Más. 6. ≤ 10 °C → Menos. 7. Fuera ≥ 8 y ≥ 24 °C → Más. 8. Dentro ≥ 8 y ≤ 15 °C → Menos. 9. Memoria de la pista ≤ percentil 10 → Menos y 10. ≥ percentil 90 → Más (misma fórmula que ncaab_memoria).
**Fases**: ENTRENO 2023-24, ELEGIR 2025, CIEGO 2026. Pasa al ciego con z > 1 en entreno y ROI > 0 en elegir. Aprueba con ROI > 0 y z ≥ 2 en ciego y n ≥ 100. Si la muestra no llega, papel desde febrero de 2027.

## Congelado antes de abrir el ciego (26/12/2026)
Con 2023-25 pasan dos de las diez: **6 (≤ 10 °C → Menos)**: +18,8 % (n 145, z 2,49) y +16,7 % (n 166, z 2,38); **9 (pista baja → Menos)**: +10,8 % (n 192, z 1,66) y +20,3 % (n 202, z 3,24).
Comprobado sin tocar 2026 (`comprobar.py`): gana en cada casa, con línea de apertura, de cierre, más alta y más baja; con todas las cuotas reales (media 1,86); z por días 3,0 y 3,7. Los partidos cortados por paliza (7-8 entradas) van en contra y están contados.
Se abre 2026 **una sola vez** con las dos reglas y sus cortes sin cambiar (la memoria sigue acumulando día a día). Aprueba cada una por separado con ROI > 0, z ≥ 2 y n ≥ 100.
Informativo, visto en entreno y no previsto en el protocolo: «Menos» a todo +5,2 % en 3.900 partidos (la línea está en la media y no en la mediana). Se mira en el ciego, pero no aprueba por sí solo sin una segunda confirmación.
