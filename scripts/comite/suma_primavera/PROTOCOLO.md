# Viento y frío sumados en la pretemporada de la MLB (1/01/2027, escrito ANTES de calcular)
Regla copiada de `../suma_tiempo/` sin tocar: viento raro / 10 mph + temperatura rara / 7,8 °C ≤ −1 → Menos. Aquí con todos los casos (no hay otra regla activa).
Datos: `../primavera_campos/` (1.467 partidos 2021-25, previsión GFS de la víspera, línea y cuota reales, orientaciones comprobadas). Lo normal: media prevista en ese campo a ±12 días en los OTROS años (≥ 8 partidos).
Un solo intento. Aprueba con n ≥ 100, ROI ≥ 5 %, z por día ≥ 2, 2021-23 y 2024-25 en positivo y media carrera peor en positivo. Si no, papel o no. El viento absoluto (≤ −6 mph) ya se miró y quedó en +8 %: no es una idea limpia del todo.
**Resultado:** +8,9 % (n 157, z 1,22); 2021-23 +17,2 %, 2024-25 −1,4 %; media carrera peor +0,6 %. No aprueba. Papel.
