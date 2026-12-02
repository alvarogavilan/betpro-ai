# Informe de mercado: tipsters, profesionales, sindicatos y estudios publicados (Ronda 3)

Fecha: 2026-12-02. Analista: investigación de mercado del comité.
Contexto: apostador en España, solo Bet365, bankroll pequeño. Sistema actual: valor Bet365 vs Pinnacle (empate/AH) pre-partido, modelo CLV de líneas de apertura NBA, totales NHL, candidatos tenis/esports.

> **Limitaciones de la investigación.** Desde este entorno solo era accesible directamente football-data.co.uk; pinnacle.com, arxiv.org, springer, boe.es, ordenacionjuego.es y las webs de los proveedores de APIs estaban bloqueados por la red. Los datos de esas fuentes proceden de los fragmentos del buscador (con enlace a la fuente original). Las cifras marcadas con **(secundaria)** vienen de terceros que citan el estudio; hay que confirmarlas antes de usarlas como hecho. Los precios de las APIs son los publicados en 2026 según el buscador: **verificar en la página oficial antes de pagar**.

---

## 1. Tipsters verificados: qué dicen los números

### 1.1 Porcentaje de rentables
| Fuente | Muestra | Resultado |
|---|---|---|
| Tips.GG Accuracy Index (ene–ago 2026) | 165 servicios de pronósticos de fútbol, stake plano | **38/165 (23%) en beneficio**; mediana de ROI de los rentables (excluyendo los top) **+2,47%**; 7 de ellos a menos de 1 punto de 0. El mejor % de acierto (76%) tuvo **ROI negativo**. [coincub/Tips.GG](https://coincub.com/press-releases/tips-gg-study-38-of-165-football-prediction-services-made-a-profit-between-january-and-august-2026/) |
| Buchdahl sobre Pyckio **(secundaria)** | 1.525 tipsters de Pyckio | **~1%** muestra ventaja genuina a largo plazo medida por CLV vs cierre de Pinnacle; el resto no se distingue de la varianza. [Spectral](https://spectralbet.com/learn/why-most-tipsters-lose-money) |
| Gruettner, Wambsganss & Back (2021), Blogabet | 1.534.041 picks de 3.484 tipsters | La "multitud" gana un 3,29% más de picks que lo implícito y un yield medio **+3,97%**. Ojo: cuotas publicadas por el tipster (a menudo en casas blandas, no siempre conseguibles en volumen). [Springer / J. Gambling Studies relacionados](https://link.springer.com/article/10.1007/s10899-023-10244-9) · [Inderscience](https://inderscience.com/offers.php?id=113263) |
| Brown & Reade (EJOR 2018), Oddsportal | comunidad de tipsters | Filtrar por experiencia o "habilidad" pasada **no mejora** el retorno; la precisión viene de la multitud, no de unos pocos. [UEA accepted manuscript](https://ueaeprints.uea.ac.uk/67529/4/Accepted_manuscript.pdf) |
| Forrest & Simmons (2000) | tipsters de prensa | Pronósticos de tipsters inferiores a las cuotas. [IDEAS/RePEc](https://ideas.repec.org/a/eee/intfor/v16y2000i3p317-331.html) · [core.ac.uk](https://core.ac.uk/download/42149577.pdf) |
| Estudio AFL (J. Gambling Studies 2023) | tipsters AFL | Acertar pronósticos no se traduce necesariamente en apostar con beneficio. [Gambling Harm Support SA](https://gamblingharmsupport.sa.gov.au/about/news/can-expert-tipsters-beat-randomness) |

**Conclusión:** de forma realista, entre un **~1% (criterio estricto CLV vs Pinnacle)** y un **~20-25% (beneficio en una ventana de meses)** aparecen como rentables; la diferencia entre ambas cifras es básicamente varianza.

### 1.2 ROI típico de los mejores
- Los genuinamente buenos rondan **+2% a +5% de yield** a largo plazo en mercados líquidos. Buchdahl reporta su propio sistema "Wisdom of the Crowd" (casas blandas vs precio justo de Pinnacle): **~20.000 apuestas, yield real 3,4% vs EV esperado 4,0%** **(secundaria, reimpresión)**. [pod-mu (reimpresión del artículo de Buchdahl)](https://pod-mu.vercel.app/blog/joseph-buchdahl's-betting-strategy)
- Ejemplo de por qué el ROI engaña: el tipster de tenis "Nishikori" en Pyckio, ~3.500 apuestas con **ROI +9%** pero **CLV esperado negativo** contra el cierre de Pinnacle. [TradeMate interview](https://www.tradematesports.com/en/blog/interview-tennis-tipster-nishikori) · [Pinnacle Odds Dropper / Buchdahl CLV](https://www.pinnacleoddsdropper.com/blog/closing-line-value--clv-demystified-by-expert-joseph-buchdahl)
- Kaunitz, Zhong & Kreiner (2017, "Beating the bookies with their own numbers"): estrategia de cuotas máximas vs consenso; paper trading +5,5% (407 apuestas de 50 $); dinero real **+8,5% en ~5 meses** con 47,2% de acierto, y **limitación severa en pocas semanas** (stakes de hasta 1,25 $). [arXiv 1710.02824](https://pdf.arxiv.org/pdf/1710.02824) · [MIT Tech Review](https://www.technologyreview.com/2017/10/19/67760/the-secret-betting-strategy-that-beats-online-bookmakers/) · [Digital Trends](https://digitaltrends.com/?p=1262128)

### 1.3 Acierto vs cuota
El acierto no significa nada sin la cuota: con cuota media `o`, el break-even es `1/o` (1,50 → 66,7%; 2,00 → 50%; 3,40 empate → 29,4%). Un buen tipster a cuota 2,00 con yield +4% acierta ~52%. El caso Tips.GG (76% de acierto con ROI negativo) es el ejemplo típico de apostar a favoritos cortos.

### 1.4 Cómo se verifica
- **Pyckio**: plataforma que audita los picks; históricamente toma las cuotas de **Pinnacle** en el momento del pick (estándar duro, permite medir CLV). [App Store](https://apps.apple.com/us/app/id982943708)
- **Blogabet**: verificación de cuotas en tiempo real y estadísticas por deporte/casa/rango de cuota, pero las cuotas pueden ser de casas blandas y existen tipsters "no verificados". [Sigma](https://sigma.world/news/tipsters-verified-performance-is-new-trust-layer/)
- **Bet2Invest**: usa cuotas de Pinnacle como referencia. [BettorEdge comparativa](https://bettoredge.com/post/tipster-platforms-comparison)
- **Betstamp**: un pick cuenta como verificado si la cuota estaba disponible en alguna casa al registrarlo. (misma fuente)
- Estándar de calidad recomendado (Buchdahl): medir **CLV contra el cierre sin margen de Pinnacle**; con CLV la señal aparece con cientos de apuestas, con ROI necesita miles. [Pinnacle Odds Dropper](https://www.pinnacleoddsdropper.com/blog/closing-line-value--clv-demystified-by-expert-joseph-buchdahl) · [Collatio Media CLV](https://collatiomedia.com/blog/what-is-closing-line-value-clv-betting)

### 1.5 Por qué los "calendarios verdes" públicos son supervivencia/varianza (cálculo propio)
- Desviación típica del ROI de N apuestas a cuota `o` ≈ `sqrt(o-1)/sqrt(N)` (aprox. con p≈1/o).
- 1.000 tipsters **sin ventaja** (yield esperado −5% por margen), 200 apuestas a cuota 2,00: σ(ROI) ≈ 7%. P(ROI > +10%) = P(Z > 2,1) ≈ 1,8% → **~18 de cada 1.000 muestran +10% por pura suerte**, y son justo los que se anuncian.
- Para demostrar yield +3% a cuota 2,00 con 2σ hacen falta ≈ (2/0,03)² ≈ **4.400 apuestas**. A cuota 3,4 (empates) ≈ 10.700. Buchdahl: un 10% de yield en 200 apuestas a 1,66 apenas tiene un 3,7% de probabilidad de ser distinguible del azar **(secundaria)**. [Collatio Media](https://collatiomedia.com/blog/what-is-closing-line-value-clv-betting)
- Sesgos adicionales: borrado de cuentas perdedoras, múltiples cuentas, picks a cuotas no conseguibles, stakes variables (ROI "por unidades" maquillado), y selección del periodo mostrado.

---

## 2. Enfoques con ventaja documentada para un minorista en España con Bet365

| Enfoque | Ventaja documentada | Velocidad de limitación | Aplicable a nosotros |
|---|---|---|---|
| **Value betting casa blanda vs Pinnacle (precio justo sin margen)** | Buchdahl ~3,4% real / 4,0% esperado (20k apuestas); Kaunitz +8,5% real | Semanas a pocos meses si se hace en volumen; Kaunitz: limitados "a las pocas semanas"; usuarios de RebelBetting reportan limitación en ~2 semanas en casas de volumen ([Trustpilot](https://ie.trustpilot.com/review/rebelbetting.com?page=8)) | **Sí, es nuestro núcleo.** La mejor ventaja documentada; el cuello de botella es la cuenta, no el modelo |
| **Surebets/arbitraje** | 1-3% por operación, sin riesgo de modelo | La más rápida en limitar; patrón muy detectable ([BetBrothers](https://betbrothers.es/casas-de-apuestas/no-limitan/)) | **No** con una sola casa (necesita 2+ casas); además quema Bet365 |
| **Bonos/promos (matched betting)** | Free bet "stake no devuelto" ≈ 65-80% de su nominal si se cubre en exchange | No limitan por esto en sí, pero bonus abuse está en T&C | Solo Bet365 → EV puntual (ver abajo); el matched betting completo requiere otras casas + Betfair Exchange ES (baja liquidez) ([casasdeapuestas.com](https://www.casasdeapuestas.com/glosario/matched-betting/), [BetBrothers Exchange](https://betbrothers.es/escuela-apuestas/betfair-exchange-como-funciona/)) |
| **Líneas tempranas / CLV** | La línea se mueve hacia la eficiencia; totales NBA de inicio de temporada sesgados (estrategia 56,7% vs cierre, Baryla et al. 2007) | Apostar temprano y ganar al cierre es la señal nº1 que usan las casas para perfilar | **Sí** (NBA apertura). Mantener, pero ojo: es lo que más delata |
| **Sesgo favorito-longshot / empate** | En 1X2 europeo hay FLB marcado; en AH no ([VoxEU/CEPR Hegarty & Whelan](https://cepr.org/voxeu/columns/forecasting-soccer-matches-betting-odds-tale-two-markets)); empate históricamente infravalorado ([Karl Whelan apuntes](https://www.karlwhelan.com/Teaching/BettingMarkets/10.EfficienciesandFavourite-LongshotBias.pdf); [Angelini & De Angelis](https://cris.unibo.it/retrieve/8c5e3d3d-d36f-4279-b566-da91767d1a5c/information_efficiency_angelini_de_angelis_singleton.pdf)) | — | **Sí**: valida evitar longshots en 1X2 de Bet365 y mirar empates; nuestro filtro draw/AH encaja |
| **Mercados nicho** (ligas menores, props, tenis ITF/Challenger, esports) | Los márgenes y errores son mayores, pero Pinnacle también es menos fiable como "verdad" y los límites de Bet365 son bajos | Rápida: stakes máximos bajos y perfilado más agresivo | Con cautela: exigir CLV vs Pinnacle con muestra, no ROI |

### 2.1 Regulación DGOJ relevante
- RD 958/2020 (comunicaciones comerciales) prohibía bonos a clientes nuevos. El **Tribunal Supremo (STS 527/2024, 2 abril 2024)** anuló, entre otros, los apartados 1 y 3 del art. 13 → vuelven los bonos de bienvenida para operadores con licencia DGOJ. Siguen vigentes requisitos de transparencia (términos visibles antes del registro, no presentar como "gratis" lo que exige contraprestación, exclusión de autoprohibidos, sin ofertas personalizadas en los 30 días tras subir límites de depósito). Hay noticias de una **enmienda del Gobierno** para volver a restringir bonos a cuentas con ≥30 días y verificadas: **estado no confirmado; comprobar en BOE/DGOJ**. [Diario de Avisos](https://diariodeavisos.elespanol.com/canariasenred/el-tribunal-supremo-de-espana-anula-restricciones-y-devuelve-los-bonos-de-bienvenida-de-casas-de-apuestas-en-espana/) · [Crónica Vasca](https://cronicavasca.elespanol.com/recomendados/20240415/ultima-vuelven-bonos-bienvenida-apuestas-deportivas-espana/847915253_0.html) · [Atlántico Hoy (enmienda)](https://www.atlanticohoy.com/recomendado/bonos-bienvenida-otra-vez-prohibidos-espana-bc-nprs_1538538_102.html)
- Comprar/usar cuentas de terceros es ilegal y fraude ([Xataka](https://www.xataka.com/especiales/cuentas-bet365-50-euros-dni-escaneado-100-asi-funciona-venta-ilegal-perfiles-documentacion-para-apostar)). No existe en España obligación de no limitar; las casas no suelen motivar la limitación.
- Límites de depósito obligatorios por defecto en operadores DGOJ (diario/semanal/mensual) — tenerlos en cuenta en la planificación de stakes.

### 2.2 Bet365 España: bono y su EV
- Oferta para nuevos clientes publicada en 2026: créditos de apuesta iguales al depósito, **hasta 100 €** (algunos afiliados citan hasta 200 € con códigos), rollover x1, solicitar en 30 días, depósito mínimo bajo. [Flashscore.es](https://www.flashscore.es/apuestas/bet365/bonos/) · [Eurosport.es](https://www.eurosport.es/apuestas/bet365/bono/) · [apuestas-deportivas.es](https://www.apuestas-deportivas.es/bono/bono-bet365/)
- EV de un crédito sin devolución de stake C apostado a cuota `o` con probabilidad justa `p`: `EV = C·p·(o−1)`. Con margen de Bet365 ~5%: cuota 4,0 → **≈0,71·C**; cuota 2,0 → ≈0,47·C. Para C=100 € y apuesta de calificación con −5% de margen: **EV neto ≈ +60-70 € una sola vez**. Usar los créditos en una selección que nuestro modelo marque con valor vs Pinnacle a cuota 3-5 lo maximiza.
- Si la cuenta ya existe, ese bono no aplica. Las promos recurrentes de Bet365 (p. ej. pagos anticipados, "2 goles de ventaja", aumentos de cuota) tienen EV positivo solo en mercados concretos: se pueden **incorporar como ajuste de cuota efectiva** en el comparador vs Pinnacle (estimar el valor de la promo como incremento de probabilidad de cobro).

### 2.3 Cómo limitan las casas (datos regulador UK, aplicable por analogía)
UKGC 2024: **4,31%** de cuentas con restricciones; el *stake factoring* es la herramienta principal; **22,4%** de los restringidos quedan entre 0 y 1% del stake máximo estándar; **46,8%** de los restringidos estaban en beneficio neto vs 25,4% del total de clientes activos; la restricción suele preceder al cierre. [UKGC blog](https://www.gamblingcommission.gov.uk/blog/post/commercial-restrictions-by-betting-operators) · [Covers](https://www.covers.com/industry/ukgc-research-reveals-gamblers-face-limits-restrictions-july-2025) · [Racing Post](https://www.racingpost.com/news/britain/staking-restrictions-and-account-closures-inside-the-gambling-commissions-latest-betting-data-a5WCz2R9nPyW/)

---

## 3. Recomendaciones accionables para nuestro sistema

### 3.1 Métrica principal: CLV (no ROI)
1. Registrar en cada apuesta: timestamp, deporte/liga/mercado, cuota Bet365 tomada, cuota Pinnacle en ese momento (sin margen, método multiplicativo o power), **cuota de cierre Pinnacle sin margen**, stake, resultado, tipo (modelo, promo, bono).
2. `CLV% = cuota_tomada / cuota_cierre_justa − 1`. Reportar CLV medio, % de apuestas con CLV>0, y ROI real vs EV esperado (como Buchdahl: si el real ≈ esperado, el modelo está calibrado).
3. Criterios de parada por estrategia (draw/AH, NBA apertura, NHL totales, tenis, esports): tras ≥300 apuestas, si CLV medio ≤ 0 con IC95% → pausar; si CLV > +2% → mantener aunque el ROI sea negativo (varianza). Tenis/esports: no pasan a dinero real sin ≥200 apuestas en papel con CLV positivo.
4. Fuente de cierres gratis para fútbol: **football-data.co.uk** (columnas `PSCH/PSCD/PSCA`, `PCAHH/PCAHA` cierre Pinnacle; `B365CH...` cierre Bet365; O/U 2.5 y AH). [notes.txt](https://www.football-data.co.uk/notes.txt) · [football-data.co.uk](https://www.football-data.co.uk/)

### 3.2 Staking
- **Kelly fraccional 1/4 (máximo 1/2)** sobre la ventaja estimada vs Pinnacle, con tope por apuesta del 2-3% del bankroll y tope diario/por jornada. La literatura recomienda fracciones por el error de estimación; Kelly completo provoca drawdowns grandes. [Uhrín et al. 2021, arXiv 2107.08827](https://arxiv.org/pdf/2107.08827) · [On Kelly Betting: limitations](https://arxiv.org/pdf/1710.01787)
- Reducir la ventaja estimada (shrink ~50%) en mercados donde Pinnacle es menos eficiente (ligas menores, esports, ITF) antes de aplicar Kelly.
- Umbral mínimo de EV: ≥2-3% en mercados principales; ≥5% en nichos.

### 3.3 Retrasar la limitación de forma ética y legal (sin engaños)
Todo lo siguiente es comportamiento legítimo; nada implica falsear identidad, usar cuentas de terceros ni otras prácticas prohibidas:
- **Priorizar mercados de alta liquidez** (ligas top, 1X2/AH/totales principales) donde Bet365 tolera más; las ligas menores y props delatan antes.
- **No apostar en el segundo exacto en que sale/cambia una línea** de forma sistemática ni a cuotas que Bet365 está a punto de corregir (los "palps"/errores obvios suelen anularse y marcan la cuenta).
- **Stakes redondos y coherentes** (p. ej. 5, 10, 15 €) en vez de cifras Kelly exactas tipo 7,43 €.
- **Evitar el patrón "solo valor extremo"**: aceptar un umbral de EV algo menor y concentrarse en la calidad; menos apuestas de más valor > muchas marginales.
- **No retirar inmediatamente cada ganancia** y mantener actividad estable; usar las promos del propio Bet365 que de todos modos tienen EV positivo.
- **No usar** surebets en Bet365 (el patrón más detectable) ni apuestas "de bono" con cobertura obvia.
- Aceptar que la limitación es probable: planificar la estrategia como **"extraer el máximo EV por cuenta"**, guardando registro para evaluar si merece la pena abrir cuentas propias en otras casas DGOJ (con nombre propio) o Betfair Exchange en el futuro.

### 3.4 Lo que NO copiar de tipsters/plataformas
- No seguir picks de tipsters por ROI o % de acierto; solo se consideraría alguno con CLV vs Pinnacle positivo y >1.000 picks verificados.
- No combinadas (el margen se multiplica), no longshots en 1X2.

---

## 4. Fuentes de datos: precios y recomendación (precios a verificar)

| Proveedor | Plan / precio (2026) | Lo útil para nosotros | Fuente |
|---|---|---|---|
| **football-data.co.uk** | Gratis | Resultados + cuotas Bet365 y Pinnacle (apertura "pre-closing" y cierre) 1X2, AH, O/U 2.5; ~22 ligas principales + "extra leagues" (con menos columnas) | [notes.txt](https://www.football-data.co.uk/notes.txt) |
| **API-Football** (api-sports) | Free 100 req/día; **Pro 19 $/mes, 7.500/día**; Ultra 29 $ (75.000/día); Mega 39 $ (150.000/día) | ~1.000+ ligas, estadísticas en vivo, eventos, alineaciones, endpoint de cuotas pre/in-play con varias casas | [api-football.com/pricing](https://www.api-football.com/pricing) · [RapidAPI](https://rapidapi.com/api-sports/api/api-football/pricing) |
| **API-NBA / API-Basketball** | API-NBA: Free 100/día; Pro 15 $ (7.500/día); Ultra 25 $; Mega 35 $ (cuotas diarias de Ultra/Mega contradictorias entre fuentes). API-Basketball Pro ~10 $ en RapidAPI | Box scores, partidos; cuotas limitadas | [api-sports.io NBA](https://api-sports.io/sports/nba) · [RapidAPI API-NBA](https://rapidapi.com/de/api-sports/api/api-nba/pricing) · [RapidAPI API-Basketball](https://rapidapi.com/it/api-sports/api/api-basketball/pricing) · [highlightly](https://highlightly.net/blogs/best-nba-apis-in-2026) |
| **The Odds API** | Starter gratis 500 créditos/mes; **20K créditos 30 $/mes**; 100K 59 $; 5M 119 $; 15M 249 $. Histórico en planes de pago (10× créditos por llamada; desde 2020) | Snapshots de cuotas (Pinnacle en región "eu") de NBA, NHL, tenis, fútbol; ideal para **cierres y CLV**. Comprobar si incluye Bet365 en su lista de casas | [the-odds-api.com](https://the-odds-api.com/) · [historical](https://the-odds-api.com/historical-odds-data/) · [oddspapi comparativa](https://oddspapi.io/blog/?p=2498) |
| **odds-api.io** | Desde **49 £/mes** (Solo: 2 casas a elegir, todos los deportes, pre y live); nuevas claves gratis pausadas | Pagas por casa: Bet365 + Pinnacle encajaría justo; una reseña dice que Pinnacle NO está — verificar | [odds-api.io](https://odds-api.io/) · [sportsapis.dev review](https://sportsapis.dev/apis/odds-api-io) |
| **Sportmonks** | Starter 29 €/mes (5 ligas); Growth 99 € (30 ligas); Pro 249 € (120 ligas); add-on cuotas 14-69 €; premium odds desde 129 €; prueba 14 días | Muy completo pero caro para nuestra escala | [plans-pricing](https://www.sportmonks.com/football-api/plans-pricing) · [nuevo pricing](https://www.sportmonks.com/blogs/introducing-our-new-pricing-setup/) · [docs odds](https://docs.sportmonks.com/v3/endpoints-and-entities/endpoints/standard-odds-feed) |

### Recomendación: un único mes de pago
**The Odds API, plan 20K (30 $/mes)**, porque:
- Nuestro núcleo (Bet365 vs Pinnacle, CLV NBA, totales NHL, tenis) depende de **cuotas de Pinnacle cerca del inicio**; para fútbol ya las tenemos gratis en football-data, pero para NBA/NHL/tenis no.
- Con 20K créditos: una llamada (1 mercado × 1 región) devuelve todos los eventos de un deporte. Ej.: NBA+NHL+tenis ATP/WTA, h2h+totales, región eu, cada 15 min en las 3 h previas → del orden de 10-15K créditos/mes; además permite unas pocas consultas históricas para backtest de CLV.
- Alternativa si el objetivo fuese **ligas menores de fútbol + estadísticas en vivo**: **API-Football Pro (19 $/mes)** — más barato, 7.500 llamadas/día, cobertura amplia y estadísticas in-play; pero sus cuotas no sustituyen a un feed de cierre de Pinnacle.
- Usar primero los niveles gratuitos (The Odds API 500 créditos, API-Football 100/día) una semana para validar cobertura (que el mercado/casa que necesitamos existe) antes de pagar.

---

## 5. Resumen ejecutivo
1. Solo ~1% (CLV estricto) a ~23% (beneficio en meses) de tipsters parecen rentables; los mejores reales rinden **+2-5% de yield**; los calendarios verdes son en gran parte suerte + supervivencia (≈18/1.000 tipsters sin ventaja muestran +10% en 200 apuestas).
2. La ventaja mejor documentada para un minorista es **exactamente lo que hacemos**: cuotas de casa blanda frente al precio justo de Pinnacle (≈3-4% de yield real, Buchdahl; +8,5% Kaunitz) — limitada por la vida de la cuenta, no por el modelo.
3. Surebets: descartadas (una casa, y quema la cuenta). Bonos: EV puntual ≈ 60-70 € del bono de Bet365 si aún no se usó; promos recurrentes como ajuste de cuota efectiva.
4. Adoptar **CLV vs cierre Pinnacle** como KPI principal, Kelly 1/4 con topes, y criterios de parada por estrategia.
5. Gasto recomendado: **The Odds API 20K (30 $)** un mes para capturar cierres de NBA/NHL/tenis; fútbol con football-data gratis.

## Fuentes (todas)
- https://coincub.com/press-releases/tips-gg-study-38-of-165-football-prediction-services-made-a-profit-between-january-and-august-2026/
- https://spectralbet.com/learn/why-most-tipsters-lose-money
- https://link.springer.com/article/10.1007/s10899-023-10244-9
- https://inderscience.com/offers.php?id=113263
- https://ueaeprints.uea.ac.uk/67529/4/Accepted_manuscript.pdf
- https://ideas.repec.org/a/eee/intfor/v16y2000i3p317-331.html
- https://core.ac.uk/download/42149577.pdf
- https://gamblingharmsupport.sa.gov.au/about/news/can-expert-tipsters-beat-randomness
- https://pod-mu.vercel.app/blog/joseph-buchdahl's-betting-strategy
- https://www.tradematesports.com/en/blog/interview-tennis-tipster-nishikori
- https://www.pinnacleoddsdropper.com/blog/closing-line-value--clv-demystified-by-expert-joseph-buchdahl
- https://collatiomedia.com/blog/what-is-closing-line-value-clv-betting
- https://pdf.arxiv.org/pdf/1710.02824
- https://www.technologyreview.com/2017/10/19/67760/the-secret-betting-strategy-that-beats-online-bookmakers/
- https://digitaltrends.com/?p=1262128
- https://apps.apple.com/us/app/id982943708
- https://sigma.world/news/tipsters-verified-performance-is-new-trust-layer/
- https://bettoredge.com/post/tipster-platforms-comparison
- https://ie.trustpilot.com/review/rebelbetting.com?page=8
- https://betbrothers.es/casas-de-apuestas/no-limitan/
- https://betbrothers.es/escuela-apuestas/betfair-exchange-como-funciona/
- https://www.casasdeapuestas.com/glosario/matched-betting/
- https://cepr.org/voxeu/columns/forecasting-soccer-matches-betting-odds-tale-two-markets
- https://www.karlwhelan.com/Teaching/BettingMarkets/10.EfficienciesandFavourite-LongshotBias.pdf
- https://cris.unibo.it/retrieve/8c5e3d3d-d36f-4279-b566-da91767d1a5c/information_efficiency_angelini_de_angelis_singleton.pdf
- https://networked.substack.com/p/a-view-from-the-pinnacle
- https://dc.etsu.edu/etsu-works/17780 (Baryla et al. 2007, sesgo totales NBA inicio de temporada)
- https://diariodeavisos.elespanol.com/canariasenred/el-tribunal-supremo-de-espana-anula-restricciones-y-devuelve-los-bonos-de-bienvenida-de-casas-de-apuestas-en-espana/
- https://cronicavasca.elespanol.com/recomendados/20240415/ultima-vuelven-bonos-bienvenida-apuestas-deportivas-espana/847915253_0.html
- https://www.atlanticohoy.com/recomendado/bonos-bienvenida-otra-vez-prohibidos-espana-bc-nprs_1538538_102.html
- https://www.xataka.com/especiales/cuentas-bet365-50-euros-dni-escaneado-100-asi-funciona-venta-ilegal-perfiles-documentacion-para-apostar
- https://www.flashscore.es/apuestas/bet365/bonos/
- https://www.eurosport.es/apuestas/bet365/bono/
- https://www.apuestas-deportivas.es/bono/bono-bet365/
- https://www.gamblingcommission.gov.uk/blog/post/commercial-restrictions-by-betting-operators
- https://www.covers.com/industry/ukgc-research-reveals-gamblers-face-limits-restrictions-july-2025
- https://www.racingpost.com/news/britain/staking-restrictions-and-account-closures-inside-the-gambling-commissions-latest-betting-data-a5WCz2R9nPyW/
- https://arxiv.org/pdf/2107.08827
- https://arxiv.org/pdf/1710.01787
- https://www.football-data.co.uk/notes.txt
- https://www.api-football.com/pricing
- https://rapidapi.com/api-sports/api/api-football/pricing
- https://api-sports.io/sports/nba
- https://rapidapi.com/de/api-sports/api/api-nba/pricing
- https://rapidapi.com/it/api-sports/api/api-basketball/pricing
- https://highlightly.net/blogs/best-nba-apis-in-2026
- https://the-odds-api.com/
- https://the-odds-api.com/historical-odds-data/
- https://oddspapi.io/blog/?p=2498
- https://odds-api.io/
- https://sportsapis.dev/apis/odds-api-io
- https://www.sportmonks.com/football-api/plans-pricing
- https://www.sportmonks.com/blogs/introducing-our-new-pricing-setup/
- https://docs.sportmonks.com/v3/endpoints-and-entities/endpoints/standard-odds-feed
