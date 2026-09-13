import {readBet365MultisportMirrorIndex,readBet365MultisportMirrorEvent} from '../ingestion/bet365-multisport-raw-mirror.js';
import {classifyVerifiedEsportsFormat} from './esports-format-segmentation.js';

const SPORTS={ESPORTS:'esports',TABLE_TENNIS:'table_tennis'};
const MIRROR_SPORTS={ESPORTS:'esports',TABLE_TENNIS:'table-tennis'};
const STORE_PREFIX='intelligence:rapid-sports-history:v1:';
const TTL_SECONDS=365*24*60*60;
const text=v=>String(v??'').trim();
const lower=v=>text(v).toLowerCase();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const safe=v=>encodeURIComponent(lower(v).replace(/[^a-z0-9._-]+/g,'-'));
const finite=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};

function participant(label){const raw=text(label);const m=raw.match(/^(.*?)\s*\(([^()]+)\)\s*$/);return{display:raw,name:text(m?.[1]||raw),nickname:m?text(m[2]):null};}
function playerKey(p={}){return lower(p?.name||p?.display||p?.nickname);}
function playerDisplay(p={}){return text(p?.display||p?.name||p?.nickname);}
function scoreFrom(input={}){const pairs=[[input.homeScore,input.awayScore],[input.scoreHome,input.scoreAway],[input?.scores?.home,input?.scores?.away],[input?.score?.home,input?.score?.away],[input?.result?.home,input?.result?.away]];for(const [a,b] of pairs){const h=finite(a),w=finite(b);if(h!==null&&w!==null)return{home:h,away:w,total:h+w};}const m=text(input.score||input.result).match(/(\d+)\s*[-:]\s*(\d+)/);return m?{home:Number(m[1]),away:Number(m[2]),total:Number(m[1])+Number(m[2])}:null;}
function classifyEsportsFormat(event={}){return classifyVerifiedEsportsFormat(event);}
function normalizeSeriesFormat(input={}){
  const raw=input.seriesFormatRaw??input.seriesFormat??input.series_format??input.bestOf??input.best_of??input.bo??input.matchFormat??input.match_format;
  const s=lower(raw);
  if(!s)return'UNKNOWN';
  if(/^3$/.test(s)||/\bbo\s*3\b|\bbest\s*of\s*3\b|\bbest-of-3\b/.test(s))return'BO3';
  if(/^5$/.test(s)||/\bbo\s*5\b|\bbest\s*of\s*5\b|\bbest-of-5\b/.test(s))return'BO5';
  if(/^1$/.test(s)||/\bbo\s*1\b|\bbest\s*of\s*1\b|\bbest-of-1\b/.test(s))return'BO1';
  return text(raw).toUpperCase();
}
// 2026-09-13 (explicit CEO order: "rebusca... alcanza el nivel máximo posible"): winner===4 (a
// real 4-2/4-1/4-0 sets result) is a genuine best-of-7 table-tennis outcome some real
// competitions use -- previously unrecognized here, silently falling through to 'UNKNOWN'.
function observedSeriesFormatFromScore(score){if(!score)return'UNKNOWN';const winner=Math.max(Number(score.home)||0,Number(score.away)||0);if(winner===2)return'BO3_OBSERVED';if(winner===3)return'BO5_OBSERVED';if(winner===4)return'BO7_OBSERVED';return'UNKNOWN';}
function tableTennisFormat(event={}){const s=lower(event.competition||event?.league?.name);if(/setka/.test(s))return'SETKA_CUP';if(/tt\s*cup|ttcup/.test(s))return'TT_CUP';if(/liga pro|liga\s*pro/.test(s))return'LIGA_PRO';return text(event.competition||event?.league?.name)||'UNKNOWN';}
function rawMarkets(snapshot={}){return(Array.isArray(snapshot.markets)?snapshot.markets:[]).map(m=>({name:text(m?.name??m?.market??m?.label),updatedAt:m?.updatedAt||snapshot?.payloadUpdatedAt||snapshot?.capturedAt||null,rows:Array.isArray(m?.odds)?m.odds:Array.isArray(m?.selections)?m.selections:[]}));}
function selectionLine(selection){const s=text(selection);let m=s.match(/([+-]\d+(?:\.\d+)?)/);if(m)return Number(m[1]);m=s.match(/(?:over|under)\s*(\d+(?:\.\d+)?)/i);return m?Number(m[1]):null;}
function sideLine(marketName,selection,line){if(line===null)return null;if(!/spread|handicap/i.test(text(marketName)))return null;if(selection==='HOME')return line;if(selection==='AWAY')return-line;return null;}
function marketFeatures(snapshot={}){const out=[];for(const market of rawMarkets(snapshot)){for(const row of market.rows){const directSelection=text(row?.selection??row?.name),explicitLine=finite(row?.line??row?.hdp??row?.max),line=explicitLine??selectionLine(directSelection),directOdd=finite(row?.odd??row?.odds??row?.decimalOdd??row?.price);if(directSelection){out.push({marketName:market.name,selection:directSelection,line,odds:directOdd,capturedAt:market.updatedAt});continue;}if(line!==null&&(row?.over!==undefined||row?.under!==undefined)){const over=finite(row?.over),under=finite(row?.under);if(over!==null)out.push({marketName:market.name,selection:`Over ${line}`,line,odds:over,capturedAt:market.updatedAt});if(under!==null)out.push({marketName:market.name,selection:`Under ${line}`,line,odds:under,capturedAt:market.updatedAt});continue;}for(const [selection,key] of [['HOME','home'],['DRAW','draw'],['AWAY','away']]){const odds=finite(row?.[key]);if(odds!==null)out.push({marketName:market.name,selection,line:sideLine(market.name,selection,line),odds,capturedAt:market.updatedAt});}}}return out;}
// 2026-09-13 (explicit CEO order: "rebusca... alcanza el nivel máximo posible"): table tennis
// used to hardcode seriesFormat/seriesFormatExplicit to 'N/A' -- meaning rapid-sports-derived-
// market-evidence.js's compatibleSeries() could never distinguish a real best-of-3 match from a
// real best-of-5/7 one when pooling total-points/total-sets history, silently contaminating the
// Wilson-lower-bound estimate across incompatible match lengths. Unlike esports (where a series
// can be called early, making a bare final score ambiguous -- hence esports only trusts a truly
// EXPLICIT provider-declared format for filtering), a SETTLED table-tennis match always plays
// every set to completion, so its real final score genuinely and unambiguously proves how many
// sets were required to win -- the same observedSeriesFormatFromScore() already proven for
// esports applies directly, with zero new data needed. seriesFormatExplicit stays sport-gated
// (table tennis never has a genuinely explicit provider signal, only ever an observed one).
function normalizeRecord(sport,snapshot={}){const home=participant(snapshot.homeTeam??snapshot.home),away=participant(snapshot.awayTeam??snapshot.away),score=scoreFrom(snapshot);const format=sport===SPORTS.ESPORTS?classifyEsportsFormat(snapshot):tableTennisFormat(snapshot);const explicitSeriesFormat=sport===SPORTS.ESPORTS?normalizeSeriesFormat(snapshot):'UNKNOWN';const seriesFormat=explicitSeriesFormat!=='UNKNOWN'?explicitSeriesFormat:observedSeriesFormatFromScore(score);return{schemaVersion:7,sport,eventId:text(snapshot.eventId??snapshot.id),competition:text(snapshot.competition??snapshot?.league?.name??snapshot?.league),format,seriesFormat,seriesFormatExplicit:sport===SPORTS.ESPORTS&&explicitSeriesFormat!=='UNKNOWN',startsAt:snapshot.startsAt||snapshot.date||null,capturedAt:snapshot.capturedAt||null,status:text(snapshot.status)||null,home,away,score,markets:marketFeatures(snapshot),marketCount:Number(snapshot.marketCount)||rawMarkets(snapshot).length,settled:Boolean(score),source:snapshot.source||'odds-api.io',bookmaker:'Bet365'};}
function mirrorSportForInternal(sport){return sport===SPORTS.TABLE_TENNIS?MIRROR_SPORTS.TABLE_TENNIS:MIRROR_SPORTS.ESPORTS;}
async function loadSportRecords(env={},sport,{maxEvents=500}={}){const mirrorSport=mirrorSportForInternal(sport),index=await readBet365MultisportMirrorIndex(env,mirrorSport),rows=Array.isArray(index?.events)?index.events:[],bounded=rows.slice(0,Math.max(1,Math.min(500,Number(maxEvents)||500))),snapshots=await Promise.all(bounded.map(row=>readBet365MultisportMirrorEvent(env,mirrorSport,row.eventId)));return snapshots.filter(Boolean).map(snap=>normalizeRecord(sport,snap));}
function aggregate(records=[]){const playerMap=new Map(),h2h=new Map(),competitionMap=new Map();for(const r of records){for(const p of [r.home,r.away]){const id=playerKey(p);if(!id)continue;const display=playerDisplay(p)||id;const x=playerMap.get(id)||{id,display,events:0,settled:0,formats:{},seriesFormats:{},competitions:{}};x.events++;if(r.settled)x.settled++;x.formats[r.format]=(x.formats[r.format]||0)+1;x.seriesFormats[r.seriesFormat]=(x.seriesFormats[r.seriesFormat]||0)+1;x.competitions[r.competition]=(x.competitions[r.competition]||0)+1;playerMap.set(id,x);}const homeId=playerKey(r.home),awayId=playerKey(r.away),pair=homeId&&awayId?[homeId,awayId].sort().join('::'):'';if(pair){const x=h2h.get(pair)||{pair,events:0,settled:0,totalScoreSum:0};x.events++;if(r.settled){x.settled++;x.totalScoreSum+=r.score.total;}h2h.set(pair,x);}const c=competitionMap.get(r.competition)||{competition:r.competition,events:0,settled:0,formats:{},seriesFormats:{}};c.events++;if(r.settled)c.settled++;c.formats[r.format]=(c.formats[r.format]||0)+1;c.seriesFormats[r.seriesFormat]=(c.seriesFormats[r.seriesFormat]||0)+1;competitionMap.set(r.competition,c);}return{players:[...playerMap.values()].sort((a,b)=>b.settled-a.settled||b.events-a.events),h2h:[...h2h.values()].map(x=>({...x,avgTotalScore:x.settled?x.totalScoreSum/x.settled:null})).sort((a,b)=>b.settled-a.settled),competitions:[...competitionMap.values()].sort((a,b)=>b.settled-a.settled||b.events-a.events)};}
async function buildRapidSportsWarehouse(env={},options={}){const esports=await loadSportRecords(env,SPORTS.ESPORTS,{maxEvents:options.maxEventsPerSport});const tableTennis=await loadSportRecords(env,SPORTS.TABLE_TENNIS,{maxEvents:options.maxEventsPerSport});const records=[...esports,...tableTennis];const summary=aggregate(records);const warehouse={schemaVersion:8,generatedAt:new Date(Number(options.nowMs??Date.now())).toISOString(),sports:[SPORTS.ESPORTS,SPORTS.TABLE_TENNIS],mirrorSports:[MIRROR_SPORTS.ESPORTS,MIRROR_SPORTS.TABLE_TENNIS],records,counts:{events:records.length,settled:records.filter(r=>r.settled).length,esports:esports.length,tableTennis:tableTennis.length,players:summary.players.length,h2h:summary.h2h.length,competitions:summary.competitions.length},summary,modelReady:false,blockers:records.some(r=>r.settled)?['CALIBRATION_AND_HOLDOUT_REQUIRED']:['NO_SETTLED_RAPID_SPORTS_HISTORY']};const kv=store(env);if(kv?.put)await kv.put(`${STORE_PREFIX}warehouse`,JSON.stringify(warehouse),{expirationTtl:TTL_SECONDS});return warehouse;}
async function readRapidSportsWarehouse(env={}){const kv=store(env);if(!kv?.get)return null;try{const raw=await kv.get(`${STORE_PREFIX}warehouse`);return raw?JSON.parse(raw):null;}catch{return null;}}
export{SPORTS,MIRROR_SPORTS,participant,playerKey,playerDisplay,scoreFrom,classifyEsportsFormat,normalizeSeriesFormat,observedSeriesFormatFromScore,tableTennisFormat,selectionLine,sideLine,marketFeatures,normalizeRecord,mirrorSportForInternal,aggregate,buildRapidSportsWarehouse,readRapidSportsWarehouse};
export default{buildRapidSportsWarehouse,readRapidSportsWarehouse};
