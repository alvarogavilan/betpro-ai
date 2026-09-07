const {putImmutable}=require('./world-sports-immutable-archive');

function text(value){return String(value??'').trim();}
function numberOrNull(value){const n=Number(value);return Number.isFinite(n)?n:null;}
function safeId(value){return text(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,100);}
function parseCsvLine(line=''){
  const out=[];let field='';let quoted=false;
  for(let i=0;i<line.length;i+=1){const ch=line[i];if(ch==='"'){if(quoted&&line[i+1]==='"'){field+='"';i+=1;}else quoted=!quoted;}else if(ch===','&&!quoted){out.push(field);field='';}else field+=ch;}
  out.push(field);return out;
}
function parseCsv(csv=''){
  const lines=String(csv||'').replace(/^\uFEFF/,'').split(/\r?\n/).filter(line=>line.trim()!=='');
  if(lines.length<2)return[];const headers=parseCsvLine(lines[0]).map(text);
  return lines.slice(1).map(line=>{const values=parseCsvLine(line),row={};headers.forEach((h,i)=>{row[h]=values[i]??'';});return row;});
}
function parseFootballDataDate(value){
  const raw=text(value);if(!raw)return null;
  const dmy=raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if(dmy){const year=Number(dmy[3].length===2?`20${dmy[3]}`:dmy[3]);const ms=Date.UTC(year,Number(dmy[2])-1,Number(dmy[1]),12,0,0);return Number.isFinite(ms)?new Date(ms).toISOString():null;}
  const parsed=Date.parse(raw);return Number.isFinite(parsed)?new Date(parsed).toISOString():null;
}
function conservativePostMatchAvailableAt(dateIso){const ms=Date.parse(dateIso||'');return Number.isFinite(ms)?new Date(ms+24*60*60*1000).toISOString():null;}
function eventIdFor(row={}){const date=parseFootballDataDate(row.Date);const home=safeId(row.HomeTeam),away=safeId(row.AwayTeam);return date&&home&&away?`${date.slice(0,10)}:${home}:${away}`:null;}
function resultPayload(row={}){return{homeTeam:text(row.HomeTeam),awayTeam:text(row.AwayTeam),fullTimeHomeGoals:numberOrNull(row.FTHG),fullTimeAwayGoals:numberOrNull(row.FTAG),fullTimeResult:text(row.FTR)||null,halfTimeHomeGoals:numberOrNull(row.HTHG),halfTimeAwayGoals:numberOrNull(row.HTAG),halfTimeResult:text(row.HTR)||null};}
function statsPayload(row={}){
  const fields={HS:'homeShots',AS:'awayShots',HST:'homeShotsOnTarget',AST:'awayShotsOnTarget',HC:'homeCorners',AC:'awayCorners',HF:'homeFouls',AF:'awayFouls',HY:'homeYellowCards',AY:'awayYellowCards',HR:'homeRedCards',AR:'awayRedCards'};
  const stats={};for(const [column,name] of Object.entries(fields)){const value=numberOrNull(row[column]);if(value!==null)stats[name]=value;}return stats;
}
function bet365HistoricalOdds(row={}){
  const markets=[];
  const h=numberOrNull(row.B365H),d=numberOrNull(row.B365D),a=numberOrNull(row.B365A);
  if(h!==null||d!==null||a!==null)markets.push({market:'h2h',period:'full_time',selections:{home:h,draw:d,away:a}});
  const over=numberOrNull(row['B365>2.5']),under=numberOrNull(row['B365<2.5']);
  if(over!==null||under!==null)markets.push({market:'totals',period:'full_time',line:2.5,selections:{over,under}});
  return markets;
}
function buildFootballDataArchiveRecords(row={},meta={}){
  const eventId=eventIdFor(row);const matchDate=parseFootballDataDate(row.Date);if(!eventId||!matchDate)return[];
  const availableAt=conservativePostMatchAvailableAt(matchDate);const base={sourceId:'football-data-co-uk',sport:'soccer',eventId,competitionId:safeId(meta.competitionId||row.Div)||null,season:safeId(meta.season)||null,availableAt,observedAt:availableAt,ingestedAt:meta.ingestedAt||new Date().toISOString()};
  const records=[{...base,dataClass:'results',payload:resultPayload(row)}];
  const stats=statsPayload(row);if(Object.keys(stats).length)records.push({...base,dataClass:'match_stats',payload:stats});
  const odds=bet365HistoricalOdds(row);if(odds.length)records.push({...base,dataClass:'historical_odds',bookmaker:'Bet365',marketIdentity:{scope:'historical_reference_only',timestampExact:false},payload:{bookmaker:'Bet365',markets:odds,pricingUse:'RESEARCH_REFERENCE_ONLY',exactSnapshotTimeKnown:false}});
  return records;
}
async function importFootballDataCsv(store,csv='',meta={}){
  const rows=parseCsv(csv);let recordsBuilt=0,persisted=0,idempotent=0,skippedRows=0;
  for(const row of rows){const records=buildFootballDataArchiveRecords(row,meta);if(!records.length){skippedRows+=1;continue;}recordsBuilt+=records.length;for(const record of records){const result=await putImmutable(store,record);if(result.persisted)persisted+=1;else if(result.idempotent)idempotent+=1;}}
  return{ok:true,sourceId:'football-data-co-uk',rowsReceived:rows.length,recordsBuilt,persisted,idempotent,skippedRows,productionPricingEligible:false,oddsTimingPolicy:'POST_MATCH_REFERENCE_ONLY_UNLESS_EXACT_SNAPSHOT_TIME_EXISTS'};
}

module.exports={parseCsv,parseFootballDataDate,conservativePostMatchAvailableAt,eventIdFor,resultPayload,statsPayload,bet365HistoricalOdds,buildFootballDataArchiveRecords,importFootballDataCsv};
