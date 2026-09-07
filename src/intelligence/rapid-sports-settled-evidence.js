import {readRapidSportsSettledIndex} from '../operations/rapid-sports-settled-backfill.js';
import {buildRapidSportsBacktest} from './rapid-sports-evidence-backtest.js';

const text=v=>String(v??'').trim();
const lower=v=>text(v).toLowerCase();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const EVENT_PREFIX='operations:rapid-sports-settled-backfill:v1:';
const eventKey=(family,id)=>`${EVENT_PREFIX}${family.toLowerCase()}:event:${encodeURIComponent(text(id))}`;
async function readJson(kv,key){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function loadFamily(env={},family,{maxEvents=1000}={}){const index=await readRapidSportsSettledIndex(env,family);const rows=Array.isArray(index?.events)?index.events:[],kv=store(env),records=[];for(const row of rows.slice(0,Math.max(1,Math.min(1500,Number(maxEvents)||1000)))){const raw=await readJson(kv,eventKey(family,row.eventId));if(raw?.normalized)records.push(raw.normalized);}return{family,sportKey:index?.sportKey||null,updatedAt:index?.updatedAt||null,indexed:rows.length,records};}
function leaderboard(backtest){const scopes=['PLAYER','H2H','FORMAT'];const out={};for(const scope of scopes){out[scope]=(backtest?.reports?.[scope]||[]).filter(x=>x.evidenceReady).slice(0,25).map(x=>({key:x.key,samples:x.samples,decided:x.decided,hitRate:x.hitRate,lower95:x.lower95,roi:x.roi,train:x.train,holdout:x.holdout}));}return out;}
async function buildRapidSportsSettledEvidence(env={},options={}){const [esports,tableTennis]=await Promise.all([loadFamily(env,'ESPORTS',options),loadFamily(env,'TABLE_TENNIS',options)]);const records=[...esports.records,...tableTennis.records];const backtest=buildRapidSportsBacktest(records,{minTrain:Number(options.minTrain)||30,minHoldout:Number(options.minHoldout)||10,holdoutFraction:Number(options.holdoutFraction)||0.2,nowMs:options.nowMs});const board=leaderboard(backtest);return{schemaVersion:1,generatedAt:new Date(Number(options.nowMs??Date.now())).toISOString(),counts:{records:records.length,esports:esports.records.length,tableTennis:tableTennis.records.length,readyGroups:backtest.readyGroups},sources:{esports:{sportKey:esports.sportKey,updatedAt:esports.updatedAt,indexed:esports.indexed},tableTennis:{sportKey:tableTennis.sportKey,updatedAt:tableTennis.updatedAt,indexed:tableTennis.indexed}},modelReady:backtest.modelReady,blockers:backtest.blockers,leaderboard:board,backtest};}
export{loadFamily,leaderboard,buildRapidSportsSettledEvidence};
export default{buildRapidSportsSettledEvidence};
