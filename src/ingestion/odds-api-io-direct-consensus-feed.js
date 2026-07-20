const bet365Adapter=require('./odds-api-io-bet365-adapter');
const {fetchBet365SeedFeed}=require('./bet365-seed-feed');

const DIRECT_PROVIDER_ID='odds-api-io-bet365-direct';
const DIRECT_SEED_EVENT_LIMIT=2;
function clean(value){return String(value??'').trim();}
function failureCode(seed={}){
  const discovery=seed?.discovery||{},consensus=discovery?.consensus||{};
  if(discovery.referenceRateLimited===true||consensus.rateLimited===true)return'ODDS_API_IO_RATE_LIMITED';
  if(consensus.capabilityBlocked===true)return'ODDS_API_IO_CAPABILITY_BLOCKED';
  if(discovery.apiFootballThirdBookmaker?.rateLimited===true||consensus?.selectedBookmakerConsensus?.rateLimited===true)return'API_FOOTBALL_RATE_LIMITED';
  return'DIRECT_BET365_CONSENSUS_EMPTY';
}
async function fetchDirectBet365ConsensusFeed(env={},fetchImpl=fetch,nowMs=Date.now()){
  const diagnostics={providerId:DIRECT_PROVIDER_ID,attempted:false,catalogEvents:0,seedLimit:DIRECT_SEED_EVENT_LIMIT,eventsAccepted:0,error:null,seed:null};
  if(!clean(env.BETPRO_ODDS_API_IO_KEY)){diagnostics.error='ODDS_API_IO_KEY_REQUIRED';return{source:DIRECT_PROVIDER_ID,fetchedAt:new Date(nowMs).toISOString(),events:[],discovery:diagnostics};}
  if(!clean(env.BETPRO_API_FOOTBALL_KEY)){diagnostics.error='API_FOOTBALL_KEY_REQUIRED';return{source:DIRECT_PROVIDER_ID,fetchedAt:new Date(nowMs).toISOString(),events:[],discovery:diagnostics};}
  diagnostics.attempted=true;
  const catalog=await bet365Adapter.fetchBet365PrematchEvents(env,fetchImpl,nowMs);
  diagnostics.catalogEvents=Array.isArray(catalog)?catalog.length:0;
  if(!diagnostics.catalogEvents){diagnostics.error='BET365_PREMATCH_CATALOG_EMPTY';return{source:DIRECT_PROVIDER_ID,fetchedAt:new Date(nowMs).toISOString(),events:[],discovery:diagnostics};}
  const seed=await fetchBet365SeedFeed({...env,BETPRO_ODDS_API_IO_SEED_EVENT_LIMIT:String(DIRECT_SEED_EVENT_LIMIT)},fetchImpl,nowMs,catalog);
  const events=Array.isArray(seed?.events)?seed.events:[];
  diagnostics.eventsAccepted=events.length;
  diagnostics.seed=seed?.discovery||null;
  diagnostics.error=events.length?null:failureCode(seed);
  return{...seed,source:DIRECT_PROVIDER_ID,fetchedAt:seed?.fetchedAt||new Date(nowMs).toISOString(),events,discovery:{...diagnostics,seed:seed?.discovery||null,directFallback:true,minimumBookmakersRequired:3,bet365Mandatory:true,committeeStillRequired:true,humanReviewStillRequired:true}};
}
module.exports={DIRECT_PROVIDER_ID,DIRECT_SEED_EVENT_LIMIT,failureCode,fetchDirectBet365ConsensusFeed};
