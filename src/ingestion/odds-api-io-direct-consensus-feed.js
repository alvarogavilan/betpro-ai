const bet365Adapter=require('./odds-api-io-bet365-adapter');
const {fetchBet365SeedFeed}=require('./bet365-seed-feed');

const DIRECT_PROVIDER_ID='odds-api-io-bet365-direct';
const DIRECT_EVENT_LIMIT=2;
const REQUIRED_SELECTIONS=Object.freeze(['home','draw','away']);
function clean(value){return String(value??'').trim();}
function bookmakerGroups(event={}){
  const groups=new Map();
  for(const quote of Array.isArray(event?.odds)?event.odds:[]){
    if(clean(quote?.market)!=='match_winner')continue;
    const bookmaker=clean(quote?.bookmaker),selection=clean(quote?.selection).toLowerCase(),odd=Number(quote?.decimalOdd);
    if(!bookmaker||!REQUIRED_SELECTIONS.includes(selection)||!Number.isFinite(odd)||odd<=1)continue;
    const key=bookmaker.toLowerCase();
    if(!groups.has(key))groups.set(key,{name:bookmaker,selections:new Set()});
    groups.get(key).selections.add(selection);
  }
  return [...groups.values()].filter(group=>REQUIRED_SELECTIONS.every(selection=>group.selections.has(selection)));
}
function completeConsensusEvent(event={}){
  const groups=bookmakerGroups(event);
  return groups.some(group=>group.name.toLowerCase()==='bet365')&&groups.length>=3;
}
function directError(seed={}){
  const discovery=seed?.discovery||{},consensus=discovery?.consensus||{};
  if(discovery.referenceRateLimited===true||consensus.rateLimited===true)return'ODDS_API_IO_RATE_LIMITED';
  if(consensus.capabilityBlocked===true)return'ODDS_API_IO_CAPABILITY_BLOCKED';
  const third=consensus?.selectedBookmakerConsensus?.apiFootballThirdBookmaker;
  if(third?.rateLimited===true)return'API_FOOTBALL_RATE_LIMITED';
  return'DIRECT_THREE_BOOKMAKER_CONSENSUS_EMPTY';
}
async function fetchDirectBet365ConsensusFeed(env={},fetchImpl=fetch,nowMs=Date.now()){
  const diagnostics={providerId:DIRECT_PROVIDER_ID,attempted:false,eventLimit:DIRECT_EVENT_LIMIT,catalogEvents:0,seedEvents:0,eventsAccepted:0,bookmakers:[],error:null,seed:null};
  if(!clean(env.BETPRO_ODDS_API_IO_KEY)){diagnostics.error='ODDS_API_IO_KEY_REQUIRED';return{source:DIRECT_PROVIDER_ID,fetchedAt:new Date(nowMs).toISOString(),events:[],discovery:diagnostics};}
  if(!clean(env.BETPRO_API_FOOTBALL_KEY)){diagnostics.error='API_FOOTBALL_KEY_REQUIRED';return{source:DIRECT_PROVIDER_ID,fetchedAt:new Date(nowMs).toISOString(),events:[],discovery:diagnostics};}
  diagnostics.attempted=true;
  const catalog=await bet365Adapter.fetchBet365PrematchEvents(env,fetchImpl,nowMs);
  diagnostics.catalogEvents=Array.isArray(catalog)?catalog.length:0;
  if(!diagnostics.catalogEvents){diagnostics.error='BET365_PREMATCH_CATALOG_EMPTY';return{source:DIRECT_PROVIDER_ID,fetchedAt:new Date(nowMs).toISOString(),events:[],discovery:diagnostics};}
  const seed=await fetchBet365SeedFeed({...env,BETPRO_ODDS_API_IO_SEED_EVENT_LIMIT:String(DIRECT_EVENT_LIMIT)},fetchImpl,nowMs,catalog);
  const seedEvents=Array.isArray(seed?.events)?seed.events:[];
  const events=seedEvents.filter(completeConsensusEvent).slice(0,1);
  diagnostics.seedEvents=seedEvents.length;
  diagnostics.eventsAccepted=events.length;
  diagnostics.seed=seed?.discovery||null;
  diagnostics.bookmakers=events.length?bookmakerGroups(events[0]).map(group=>group.name):[];
  diagnostics.error=events.length?null:directError(seed);
  return{...seed,source:DIRECT_PROVIDER_ID,fetchedAt:seed?.fetchedAt||new Date(nowMs).toISOString(),events,discovery:{...diagnostics,directFallback:true,internalProviderBudgetBypassed:true,minimumBookmakersRequired:3,bet365Mandatory:true,maxQuoteAgeMinutes:15,committeeStillRequired:true,humanReviewStillRequired:true}};
}
module.exports={DIRECT_PROVIDER_ID,DIRECT_EVENT_LIMIT,REQUIRED_SELECTIONS,bookmakerGroups,completeConsensusEvent,directError,fetchDirectBet365ConsensusFeed};
