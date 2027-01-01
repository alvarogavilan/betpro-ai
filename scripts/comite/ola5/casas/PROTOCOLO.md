# Casas de apuestas con licencia en España — encargo ola 5
Inicio 1/01/2027. Solo WebSearch/DGOJ/prensa/football-data.co.uk. No se entra en webs de casas.
## Regla del cálculo de cuotas (escrita antes de calcular)
- Fuente football-data.co.uk, temporadas 2023-24 a 2026-27, ligas principales (E0-E3,SC0,D1,D2,I1,I2,SP1,SP2,F1,F2,N1,B1,P1,T1,G1). Cuota previa (no de cierre) 1X2.
- Solo casas del archivo con licencia española. Retorno = (media de mejor cuota x probabilidad justa). Prob. justa: cierre de Pinnacle sin margen (proporcional); si falta, media de cierre del mercado sin margen.
- Se informa: ROI teórico apostando igual a cada resultado, según cada combinación de casas; y mejora al añadir cada casa a Bet365+Betfair.
- Solo partidos con todas las casas comparadas (misma muestra).
## Hallazgos
- Muestras (según lo que trae el archivo): A=2023-24 (Bet365,Bwin,Interwetten,William Hill); B=2024-25 (Bet365,Betfair casa,Bwin,William Hill, +Betfair intercambio con 2 % de comisión de ganancias); C=2026-27 (Bet365, Paddy Power como sustituto de Betfair casa por ser del mismo grupo, Bwin). Se excluyen 1XBet, BetVictor, Coral, Ladbrokes... (sin licencia española o no comprobada).
- Además (teórico, no una regla de apuesta): % de cuotas que superan en >=2 % la cuota justa de Pinnacle PREVIA y su ganancia real a 1 unidad, por combinación.
### Guardado 1 (1/01/2027)
- DGOJ web no accesible desde este contenedor: no se pudo abrir el registro oficial. Solo buscador.
- Límite CONJUNTO de depósitos entre todas las casas: 700 €/día, 1.750 €/semana, 3.300 €/4 semanas, desde 25/03/2027 (RD 520/2026). https://www.gamblinginsider.com/es/?p=107450 · https://gamblingmaps.org/es/regulacion/espana/operadores · https://www.gambling.com/es/news/nuevo-limite-depositos-casinos-online
- Bonos de bienvenida permitidos otra vez desde abril 2024 (Tribunal Supremo); reforma en consulta (mayo-junio 2026) puede volver a cerrarlos. https://www.gambling.com/es/casas-de-apuestas/bonos-de-apuestas-deportivas
- 77 operadores con licencia general, 44 con apuestas deportivas (sept 2026): https://www.gestiopolis.com/apuestas-deportivas-en-espana-solo-44-operadores-con-licencia-dgoj/
- Cálculo football-data: salida_mejor.txt
### Guardado 2
- Betfair intercambio sigue en España; liquidez solo entre españoles (una sola fuente comercial): https://gainblers.com/es/casas-de-apuestas/betfair/
- William Hill/888: siguen con licencia; compra por Bally's Intralot prevista T4 2026-T1 2027: https://www.yogonet.com/international/news/2026/06/05/122933-ballys-intralot-reaches-326-million-deal-to-acquire-william-hill-and-888-owner-evoke
- Pinnacle: SIN licencia DGOJ según https://betbrothers.es/casas-de-apuestas/no-limitan/ -> descartada.
- Límites a ganadores: todas las grandes limitan; ha habido demandas ganadas: https://www.xataka.com/magnet/crees-que-puedes-ganar-a-largo-plazo-a-casa-apuestas-porque-no-sabes-como-te-calan-principio
- Aportación marginal (salida_marginal.txt): a quien tiene Bet365+Betfair, Bwin +1,3 % de cuota en favoritos 2026-27 (+0,6 % en 2024-25), William Hill +1,0 % (2024-25).
### Guardado 3
- RETABET recibe cuotas de Kambi (Odds Feed+), acuerdo 21/07/2026: https://agbrief.com/news/world/21/07/2026/kambi-and-retabet-group-sign-multi-year-odds-feed-agreement/
- Betano entra en España (27/07/2026, por comprobar): https://sbcnews.co.uk/europe/2026/07/27/kaizen-betano-spain/
- Winamax: licencia DGOJ GA/2018/017; Trustpilot 1,2/5 (ago 2026), quejas OCU feb 2026: https://www.eurosport.es/apuestas/winamax/ https://www.ocu.org/reclamar/lista-reclamaciones-publicas/no-me-dan-la-promocion-de-bien/d168a236ae20ebd409
- Interwetten: licencia DGOJ, freebet 50 € o bono 200 € (fuentes contradictorias): https://www.gambling.com/es/casas-de-apuestas/interwetten
- Bonos (comparadores, condiciones sin confirmar): Bwin 1ª apuesta asegurada 100 €; Sportium freebets hasta 200 (cuota 1,50); Versus hasta 200 (cuota 2); Codere 50 % hasta 100 (cuota 2); Luckia 50 % de 1ª perdida hasta 200: https://casasdeapuestas.com/bonos/bienvenida/ https://www.flashscore.es/apuestas/bonos-apuestas/
- NCAA por casa: nada publicado fiable; solo Sportium citado para March Madness (flashscore).
### Guardado 4
- Marathonbet: licencias de APUESTAS extinguidas (julio 2025); solo casino: https://www.casasdeapuestas.com/noticias/marathonbet-suspende-temporalmente-las-apuestas-deportivas-en-espana/ -> descartada.
- Betano: licencia desde 14/07/2026 (Kaizen Gaming XYZ PLC), a 24/07 aún no admitía clientes: https://betbrothers.es/noticias/betano-espana-lanzamiento/
- Casumo usa Kambi (reseña): https://www.gambling.com/es/casas-de-apuestas
- Sentencias: Oviedo nº 11, 6/07/2021 (limitar = abusivo): https://www.lawandtrends.com/noticias/civil/la-justicia-declara-abusivo-penalizar-a-los-clientes-de-casas-de-apuestas-cuando-ganan-1.html ; AP Cantabria: https://www.poderjudicial.es/cgpj/es/Poder-Judicial/Noticias-Judiciales/Una-casa-de-apuestas-debera-levantar-la-restriccion-a-un-jugador-online-con-ganancias-superiores-a-la-media
- Sportium: pago anticipado 2 goles y 20 puntos NBA: https://www.elindependiente.com/apuestas/mejores-casas-de-apuestas-con-cash-out/
### Guardado 5
- Retabet: GA/2014/001; depósito mín 20, retirada mín 10; Trustpilot 1,6/5: https://www.flashscore.es/apuestas/retabet/ https://www.eurosport.es/apuestas/retabet/
- Bwin: ElectraWorks (Ceuta), licencia DGOJ: https://www.eurosport.es/apuestas/bwin/ ; William Hill: dep./ret. mín 10 €, hasta 200 € en apuestas gratis: https://www.flashscore.es/apuestas/williamhill/ https://www.flashscore.es/apuestas/williamhill/bonos/
- Betway: Betway Spain SA, DGOJ: https://www.fichajes.net/apuestas/casas-de-apuestas/betway
- Sportium: "eSports-Fútbol" activo: https://www.elindependiente.com/apuestas/casas-de-apuestas-esports/
### Guardado 6 y conclusión (1/01/2027)
- Winamax premio máx. 550.000 € (Eurosport): https://www.eurosport.es/apuestas/casas-de-apuestas-que-no-limitan/ . Retabet: 25 % de lo perdido en mesa en directo (21-27/09/2026, cuota mín 1,70): https://betbrothers.es/casas-de-apuestas/retabet/cashback-tenis-de-mesa/
- TonyBet rehomologada en junio 2026; LeoVegas, Pastón, Yaass siguen listadas en 2026 (fuentes secundarias). MRG (Mr Green): licencia extinguida.
- Comparar casas NO convierte en ganadora una apuesta sin ventaja: con 4 casas sigue en -3,8 % (2024-25).
- Ninguna fuente dice qué casa española da los partidos de universidades pequeñas: NO demostrado. Lo comprueba el dueño a mano.
- Orden: 1 Bwin, 2 Retabet (solo si pasa la comprobación), 3 William Hill. Descartadas: Pinnacle, Marathonbet; Betano, a la espera.
- Límites del cálculo: es 1X2 de fútbol, no totales de baloncesto; Paddy Power hace de Betfair en 2026-27; William Hill no está en el archivo desde 2025-26; el intercambio del archivo es el internacional, no el español. No hay año con 5 casas legales clásicas: la 5.ª es el intercambio.
