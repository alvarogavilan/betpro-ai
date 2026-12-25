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
