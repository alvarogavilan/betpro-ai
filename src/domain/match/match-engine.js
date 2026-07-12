const SAFETY = Object.freeze({ marketingAutoPublishDisabled:true, realBettingDisabled:true, paymentsAutomatic:false, telegramRealSendDisabled:true, humanApprovalRequired:true });

function clamp(n,min,max){ return Math.max(min, Math.min(max, Number(n)||0)); }

export function analyzeMatchDomain(input = {}, deps = {}) {
  const now = deps.now || (() => new Date());
  const openingOdd = Number(input.openingOdd ?? 2.10);
  const currentOdd = Number(input.currentOdd ?? 1.92);
  const liquidity = Math.max(0, Math.min(100, Number(input.liquidity ?? 72)));
  const bookmakerCount = Number(input.bookmakerCount ?? 8);
  const formHome = Number(input.formHome ?? 74);
  const formAway = Number(input.formAway ?? 68);
  const xgHome = Number(input.xgHome ?? 1.82);
  const xgAway = Number(input.xgAway ?? 1.21);
  const injuriesHome = Number(input.injuriesHome ?? 1);
  const injuriesAway = Number(input.injuriesAway ?? 2);
  const oddMovePct = openingOdd ? +(((currentOdd - openingOdd) / openingOdd) * 100).toFixed(2) : null;
  const impliedOpenPct = openingOdd ? +(100/openingOdd).toFixed(2) : null;
  const impliedNowPct = currentOdd ? +(100/currentOdd).toFixed(2) : null;
  const marketPressure = oddMovePct !== null && oddMovePct < -5 ? 'positive' : oddMovePct > 5 ? 'negative' : 'neutral';
  const dataQuality = Math.round((liquidity * 0.45) + (Math.min(bookmakerCount,10)*5.5));
  const formEdge = Math.max(-20, Math.min(20, formHome - formAway));
  const xgEdge = Math.max(-25, Math.min(25, (xgHome - xgAway) * 18));
  const injuryEdge = Math.max(-10, Math.min(10, (injuriesAway - injuriesHome) * 3));
  const marketEdge = marketPressure === 'positive' ? 11 : marketPressure === 'negative' ? -8 : 2;
  const raw = 55 + formEdge*0.45 + xgEdge*0.55 + injuryEdge + marketEdge + (dataQuality-60)*0.15;
  const aiScore = Math.max(1, Math.min(99, Math.round(raw)));
  const confidence = Math.max(35, Math.min(96, Math.round(aiScore*0.62 + dataQuality*0.38 - (Math.abs(oddMovePct||0)>14?8:0))));
  const riskScore = Math.max(1, Math.min(100, Math.round(100 - confidence + (liquidity<45?18:0) + (bookmakerCount<5?12:0))));
  const risk = riskScore < 28 ? 'Bajo' : riskScore < 58 ? 'Medio' : 'Alto';
  const evidence = +(Math.max(4, Math.min(9.4, (confidence/100)*7.2 + (dataQuality/100)*2.2)).toFixed(1));
  const value = aiScore >= 72 && confidence >= 68 && risk !== 'Alto';
  const expectedEdge = value && impliedNowPct ? +((aiScore - impliedNowPct) / 10).toFixed(1) : null;
  const factors = [`Calidad de datos: ${dataQuality}/100`,`Movimiento de cuota: ${oddMovePct}%`,`Presion de mercado: ${marketPressure}`,`Diferencia forma reciente: ${formEdge}`,`Diferencia xG estimada: ${(xgHome-xgAway).toFixed(2)}`,`Cobertura casas: ${bookmakerCount}`];
  return { match: input.match || 'Real Madrid vs Barcelona', market: input.market || '1X2', selection: input.selection || 'Home', aiScore, confidence, risk, evidence, value, expectedEdge, marketPressure, metrics: { openingOdd, currentOdd, oddMovePct, impliedOpenPct, impliedNowPct, liquidity, bookmakerCount, dataQuality, formHome, formAway, xgHome, xgAway, injuriesHome, injuriesAway }, factors, conclusion: value ? 'El motor detecta lectura favorable, pero mantiene modo alpha y exige revision humana antes de cualquier publicacion.' : 'El motor no fuerza decision. La senal actual requiere mas evidencia o mejor estabilidad de mercado.', safety: SAFETY, generatedAt: now().toISOString() };
}

export function normalizeMatchInput(input = {}, base = {}) {
  return { match: input.match || `${base.home || 'Real Madrid'} vs ${base.away || 'Barcelona'}`, home: input.home || base.home || 'Real Madrid', away: input.away || base.away || 'Barcelona', market: input.market || base.market || '1X2', selection: input.selection || 'Home', currentOdd: Number(input.odd || input.currentOdd || base.currentOdd || 1.92), openingOdd: Number(input.openingOdd || base.openingOdd || 2.10), dataQuality: Number(input.dataQuality || base.dataQuality || 76), liquidity: Number(input.liquidity || base.liquidity || 72), bookmakerCount: Number(input.bookmakerCount || base.bookmakerCount || 8), formHome: Number(input.formHome || base.formHome || 74), formAway: Number(input.formAway || base.formAway || 68), xgHome: Number(input.xgHome || base.xgHome || 1.82), xgAway: Number(input.xgAway || base.xgAway || 1.21), injuriesHome: Number(input.injuriesHome || base.injuriesHome || 1), injuriesAway: Number(input.injuriesAway || base.injuriesAway || 2) };
}
export { clamp };
