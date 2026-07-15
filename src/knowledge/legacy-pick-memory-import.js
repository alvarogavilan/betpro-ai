function text(value){ return String(value ?? '').trim(); }
function finite(value){ const n=Number(value); return Number.isFinite(n)?n:null; }

function normalizeResult(row={}){
  const raw=text(row.resultado||row.result).toUpperCase();
  if(row.push===true||row.void===true||row.hit===null||raw.includes('NULA')||raw.includes('VOID')) return 'VOID';
  if(row.hit===true||raw.includes('GANADA')||raw.includes('WON')) return 'WON';
  if(row.hit===false||raw.includes('PERDIDA')||raw.includes('LOST')) return 'LOST';
  return null;
}

function extractOdds(row={}){
  const values=[row.odd,row.marketOdd,row.cuota,row.minOdds,row?.betReal?.odd,row.realOdd,row?.realOdds?.odd,row?.detail?.forecast?.betReal?.odd,row?.forecast?.betReal?.odd,row?.verification?.exactOdd,row.exactOdd];
  for(const value of values){ const n=finite(String(value??'').replace(',','.')); if(n!==null&&n>1) return n; }
  return null;
}

function marketFamily(value){
  const m=text(value).toLowerCase();
  if(m.includes('hándicap')||m.includes('handicap')) return 'ASIAN_HANDICAP';
  if(m.includes('ambos')||m.includes('btts')) return 'BTTS';
  if(m.includes('córner')||m.includes('corner')) return 'CORNERS';
  if(m.includes('tarjeta')||m.includes('card')) return 'CARDS';
  if(m.includes('menos')||m.includes('under')) return 'UNDER';
  if(m.includes('más')||m.includes('over')||m.includes('gol')) return 'OVER';
  if(m.includes('doble')) return 'DOUBLE_CHANCE';
  return m?'OTHER':null;
}

function stableId(row={},index=0){
  const raw=text(row.id||row.eventId||row.fixtureId||`${row.home||''}:${row.away||''}:${row.market||row.mercado||row.pick||''}:${row.createdAt||row.timestamp||index}`);
  return raw.toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,'');
}

export function normalizeLegacyPick(row={},index=0){
  const result=normalizeResult(row);
  const odds=extractOdds(row);
  const league=text(row.league||row.liga);
  const market=text(row.market||row.mercado||row.pick);
  const home=text(row.home||row.homeTeam);
  const away=text(row.away||row.awayTeam);
  const minute=finite(row.minuteAtSend??row.minute??row.minuto);
  const blockers=[];
  if(!result) blockers.push('LEGACY_RESULT_UNRESOLVED');
  if(!league) blockers.push('LEGACY_LEAGUE_REQUIRED');
  if(!market) blockers.push('LEGACY_MARKET_REQUIRED');
  if(!home||!away) blockers.push('LEGACY_FIXTURE_IDENTITY_REQUIRED');
  if(result!=='VOID'&&odds===null) blockers.push('LEGACY_ODDS_REQUIRED');
  const id=stableId(row,index);
  if(!id) blockers.push('LEGACY_RECORD_ID_REQUIRED');
  return {
    ok:blockers.length===0,
    blockers,
    record:blockers.length?null:{
      schemaVersion:1,
      id:`legacy:${id}`,
      sourceSystem:'smart-money-pro-v8.5',
      evidenceClass:'LEGACY_PERFORMANCE_MEMORY_ONLY',
      certifiedSportingEvidence:false,
      league,
      homeTeam:home,
      awayTeam:away,
      market,
      marketFamily:marketFamily(market),
      result,
      odds,
      minute:minute===null?null:minute,
      confidence:finite(row.confidence??row.confianza),
      profitUnits:result==='WON'?Math.max(0,odds-1):result==='LOST'?-1:0,
      legacyPublished:Boolean(row.telegramMessageId||row.freeMessageId||row.graded),
      legacyGraded:Boolean(row.graded),
      importedAt:null,
      humanReviewRequired:true,
      externalEffectsExecuted:false
    }
  };
}

export function buildLegacyImportBatch(input={}){
  const telegramLog=Array.isArray(input.telegramLog)?input.telegramLog:[];
  const forecastlog=Array.isArray(input.forecastlog)?input.forecastlog:[];
  const source=[...telegramLog,...forecastlog];
  const accepted=[]; const rejected=[]; const seen=new Set();
  source.forEach((row,index)=>{
    const normalized=normalizeLegacyPick(row,index);
    if(!normalized.ok){ rejected.push({index,blockers:normalized.blockers}); return; }
    if(seen.has(normalized.record.id)) return;
    seen.add(normalized.record.id);
    accepted.push({...normalized.record,importedAt:new Date(input.now||Date.now()).toISOString()});
  });
  const settled=accepted.filter(x=>x.result==='WON'||x.result==='LOST'||x.result==='VOID');
  const units=settled.reduce((sum,x)=>sum+x.profitUnits,0);
  return {
    ok:accepted.length>0,
    accepted,
    rejected,
    summary:{received:source.length,accepted:accepted.length,rejected:rejected.length,won:settled.filter(x=>x.result==='WON').length,lost:settled.filter(x=>x.result==='LOST').length,void:settled.filter(x=>x.result==='VOID').length,units:Math.round(units*1000)/1000},
    safety:{historicalMemoryOnly:true,canApprovePick:false,publish:false,telegram:false,x:false,betting:false,payments:false,humanReviewRequired:true}
  };
}

export async function persistLegacyImport(env={},input={}){
  const batch=buildLegacyImportBatch(input);
  if(!env?.LIVE_KV||typeof env.LIVE_KV.put!=='function') return {...batch,ok:false,persisted:false,blockers:['LIVE_KV_REQUIRED']};
  const runId=text(input.runId)||Date.now().toString(36);
  for(const record of batch.accepted){ await env.LIVE_KV.put(`betpro:legacy:pick-memory:${record.id}`,JSON.stringify(record)); }
  await env.LIVE_KV.put(`betpro:legacy:imports:${runId}`,JSON.stringify({runId,summary:batch.summary,createdAt:new Date(input.now||Date.now()).toISOString()}));
  await env.LIVE_KV.put('betpro:legacy:imports:latest',JSON.stringify({runId,summary:batch.summary}));
  return {...batch,persisted:true,runId};
}

export default {normalizeLegacyPick,buildLegacyImportBatch,persistLegacyImport};