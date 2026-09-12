import runtime from './live-prematch-entrypoint-v58.js';
import {buildFullJornadaMarketRadar} from '../operations/full-jornada-market-radar.js';
import {dataCenterHtml,handleBetproDataCenterApi,handleShotsModelCalibrateApi} from '../operations/betpro-data-center.js';
import funnelDiagnostic from '../operations/prematch-funnel-diagnostic.js';

// Production activation marker for the zero-cost PREMATCH funnel diagnostic.
const TEXT_HEADERS={'content-type':'text/plain; charset=utf-8','cache-control':'no-store'};
function txt(body,status=200){return new Response(String(body??''),{status,headers:TEXT_HEADERS});}
function marketLine(m={}){return `${m.rawMarket||'UNKNOWN'} | family=${m.family||'-'} | rawRows=${m.rawRows??0} | normalizedQuotes=${m.normalizedQuotes??0} | auto=${m.autoEligibleQuotes??0} | analysisOnly=${m.analysisOnlyQuotes??0} | state=${m.coverageState||'-'}`;}
async function diagnosticText(env){
 const report=await buildFullJornadaMarketRadar(env,{horizonHours:36,maxEvents:100,nowMs:Date.now()});
 const lines=[
  'BETPRO JORNADA DIAGNOSTICO',
  `Generado: ${report.generatedAt}`,
  `Eventos: ${report.counts?.events||0} | rawMarkets: ${report.counts?.rawMarkets||0} | normalizedQuotes: ${report.counts?.normalizedQuotes||0} | freshQuotes: ${report.counts?.freshQuotes||0} | pipelineRows: ${report.counts?.provisionalPipelineRows||0}`,
  `AutoEligibleQuotes: ${report.counts?.autoEligibleQuotes||0} | AnalysisOnlyQuotes: ${report.counts?.analysisOnlyQuotes||0} | UnknownRawMarkets: ${report.counts?.unknownRawMarkets||0}`,
  ''
 ];
 const events=(report.events||[]).slice(0,5);
 if(!events.length)lines.push('NO HAY EVENTOS FUTUROS EN EL HORIZONTE.');
 for(const event of events){
  lines.push(`${event.homeTeam||'?'} vs ${event.awayTeam||'?'} | ${event.competition||'-'}`);
  lines.push(`raw=${event.rawMarketCount||0} normalized=${event.normalizedQuoteCount||0} fresh=${event.freshQuoteCount||0} auto=${event.autoEligibleQuoteCount||0} analysisOnly=${event.analysisOnlyQuoteCount||0}`);
  for(const m of (event.marketCoverage||[]).slice(0,12))lines.push(` - ${marketLine(m)}`);
  lines.push('');
 }
 lines.push('Interpretacion: si rawMarkets>0 y normalizedQuotes=0, el bloqueo sigue en el formato raw/normalizacion. Si normalizedQuotes>0 pero pipelineRows=0, el bloqueo esta en identidad completa/modelo/evidencia.');
 return txt(lines.join('\n'));
}
async function funnelText(env){
 const report=await funnelDiagnostic.readLastPrematchFunnel(env);
 if(!report?.ok)return txt(`BETPRO PREMATCH FUNNEL\nEstado: ${report?.reason||'UNAVAILABLE'}`,404);
 const run=report.observedRun||{};
 const lines=[
  'BETPRO PREMATCH FUNNEL',
  `Run: ${run.completedAt||run.fetchedAt||'-'} | provider=${run.selectedProvider||'-'}`,
  `Eventos=${run.eventsReceived||0} | Accepted=${run.opportunitiesAccepted||0} | Rejected=${run.opportunitiesRejected||0} | HumanReview=${run.picksReadyForReview||0}`,
  `ProviderError=${run.providerError||'none'}`,
  '',
  'TOP REJECTIONS'
 ];
 for(const row of (report.topRejections||[]).slice(0,12))lines.push(` - ${row.reason}: ${row.count}`);
 lines.push('','FAMILY SURVIVAL');
 for(const row of (report.families||[]).slice(0,30)){
  const reject=Object.entries(row.rejectionReasons||{}).sort((a,b)=>Number(b[1])-Number(a[1])).slice(0,3).map(([k,v])=>`${k}:${v}`).join(',');
  const b=row.blocked||{};
  lines.push(` - ${row.family} | observed=${row.requested} normalized=${row.normalized} bet365=${row.bet365Verified} identity=${row.exactIdentity} ready=${row.structurallyEligible} committee=${row.committeeApproved} candidates=${row.humanReviewReady} | freshness=${b.freshness||0} history=${b.history||0} identityBlocked=${b.identity||0} ev=${b.ev||0} committeeBlocked=${b.committee||0} bet365Blocked=${b.bet365||0} exploratory=${b.exploratory||0} | topBlocker=${row.topBlocker||'none'}:${row.topBlockerCount||0} | rejects=${reject||'none'}`);
 }
 lines.push('',`ExploratoryOnly=${report.diagnosis?.exploratoryOnly||0} | MarketIncomplete=${report.diagnosis?.marketIncomplete||0} | StaleQuote=${report.diagnosis?.staleQuote||0} | Bet365Missing=${report.diagnosis?.bet365VerificationRequired||0}`);
 lines.push('Safety: read-only, zero provider calls, no odds/secrets, no gate changes.');
 return txt(lines.join('\n'));
}

export default{
 fetch(request,env,ctx){
  const url=new URL(request.url);
  if(url.pathname==='/health/full-jornada-diagnostic.txt')return diagnosticText(env).catch(error=>txt(`ERROR: ${String(error?.message||error)}`,500));
  if(url.pathname==='/health/prematch-funnel.txt')return funnelText(env).catch(error=>txt(`ERROR: ${String(error?.message||error)}`,500));
  if(url.pathname==='/betpro/data-center')return dataCenterHtml();
  if(url.pathname==='/api/admin/data-center')return handleBetproDataCenterApi(request,env);
  if(url.pathname==='/api/admin/shots-model/calibrate')return handleShotsModelCalibrateApi(request,env);
  return runtime.fetch(request,env,ctx);
 },
 scheduled(controller,env,ctx){return runtime.scheduled(controller,env,ctx);}
};

export{diagnosticText,funnelText};
