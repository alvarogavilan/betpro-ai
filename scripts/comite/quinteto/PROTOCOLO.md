# Universitario (masculino y femenino): la estrella no sale en el quinteto (25/12/2026, escrito antes de ver datos)
Causa: en universitario hay más de 360 equipos y apenas se anuncian las bajas. El quinteto se ve al empezar. Si falta un titular fijo muy importante, la línea de antes puede no contarlo.
## Datos
ESPN: quinteto, minutos y puntos de cada jugador (workflow quinteto-datos, masculino 2010-26, femenino 2018-26) + línea de cierre ya unida (ncaab.pkl, ncaaw.pkl).
## Definición (solo con partidos anteriores de la temporada)
- **Titular fijo**: el equipo lleva ≥ 6 partidos, él jugó ≥ 80 % de ellos y fue titular en ≥ 80 % de los que jugó, con ≥ 25 minutos de media, y **jugó el partido anterior** (baja nueva: si ya faltaba, la casa lo sabe).
- **Falta**: no está en el quinteto. (Se cuenta también si luego sale del banquillo: en ese momento no se puede saber.)
- **Peso**: su media de puntos dividida entre la del equipo.
- Se descartan los partidos sin los 5 titulares de cada lado.
## Reglas (6, y nada más)
1. Contra el equipo al que le falta, hándicap de cierre: peso ≥ 15 % · ≥ 20 % · ≥ 25 %. Si faltan titulares en los dos, no se juega.
2. Menos puntos del total con los mismos tres pesos (en cualquiera de los dos equipos).
## Fases
Masculino: entreno hasta 2016-17, elegir 2017-18 a 2020-21 y **examen una vez, de 2021-22 a dic-2026**. Pasa al examen lo que gane en las dos primeras. Femenino: confirmación con la regla que apruebe.
Aprueba con z ≥ 2,4 en el examen (6 reglas), ≥ 2 de 3 temporadas positivas y n ≥ 100. Después, comprobar precio real en directo antes de avisar.
Control: el mismo cálculo con ausencias no nuevas (faltó también el partido anterior), que la casa ya conoce, no debería ganar.

## Resultado de las dos primeras fases (25/12/2026, 22:25 UTC; examen sin mirar)
Las 6 reglas con baja NUEVA no pasan (−10 % a 0 %). El control sale al revés de lo previsto: con baja que YA venía del partido anterior, contra el equipo ≥ 20 % gana +7,5 % y +8,0 %, y Menos total ≥ 20 % gana +13,7 % y +3,2 %.
Explicación posible (a posteriori): la «nueva» mezcla suplencias por decisión del entrenador con bajas reales; la que ya faltó el partido anterior es una baja de verdad.
## Enmienda, escrita antes de abrir el examen 2021-22 a dic-2026
- **Dos pruebas y nada más**, con baja confirmada (faltó el partido anterior y no sale en el quinteto), peso ≥ 20 %: (H) contra su equipo al hándicap de cierre; (T) Menos del total.
- Como la hipótesis ha cambiado al ver datos, cada una aprueba solo con z ≥ 2,24, ≥ 3 de 5 temporadas positivas y ganancia también en el femenino (mismo cálculo, sin elegir nada).
- Los otros pesos (15 % y 25 %) se enseñan solo como información.

## Resultado del examen masculino (25/12/2026, abierto una vez): NO aprueba
- (H) contra su equipo, peso ≥ 20 %: **+0,7 %** (n 679, z 0,19). (T) Menos del total ≥ 20 %: **−3,0 %** (n 782, z −0,90). Pedían z ≥ 2,24.
- La línea masculina ya cuenta casi toda la baja: el equipo sin su estrella solo rinde 1,3 puntos peor que la línea.
## Pistas que quedan en papel (reglas congeladas; examen el 13/04/2027 con partidos del 26/12/2026 al 10/04/2027)
- **F. Femenino, falta una titular fija con peso ≥ 20 % (baja nueva o ya conocida) → contra su equipo al hándicap de cierre.** Hasta 2023: +11,7 % (n 473, z 2,81). Desde 2024: +4,3 % (n 261, z 0,74). El equipo rinde 2,6 puntos peor que la línea. No aprueba: era solo la confirmación de una regla masculina que ha fallado, y lo reciente es flojo.
- **M. Masculino, baja que ya venía del partido anterior con peso ≥ 25 % → Menos del total.** +9,3 % (n 152), +15,0 % (n 171) y +7,7 % (n 236, z 1,27). No aprueba: es uno de los pesos que se miraban solo como información.
- Cada una aprueba con n ≥ 60 en los partidos nuevos, ganancia > 0 y z ≥ 1,96 juntando los nuevos con los de 2024 en adelante (F) o de 2022 en adelante (M). Antes de avisar, comprobar el precio real en directo.
