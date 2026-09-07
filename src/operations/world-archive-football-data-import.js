const {importFootballDataCsv}=require('../intelligence/football-data-world-archive-importer');

const BASE_URL='https://www.football-data.co.uk/mmz4281';
const ALLOWED_DIVISION=/^[A-Z][A-Z0-9]{0,3}$/;
const ALLOWED_SEASON=/^\d{4}$/;
function text(v){return String(v??'').trim();}
function store(env){return env?.LIVE_KV||env?.BETPRO_MEMORY||null;}
function buildFootballDataUrl(season,division){const s=text(season),d=text(division).toUpperCase();if(!ALLOWED_SEASON.test(s))throw new Error('FOOTBALL_DATA_SEASON_INVALID');if(!ALLOWED_DIVISION.test(d))throw new Error('FOOTBALL_DATA_DIVISION_INVALID');return `${BASE_URL}/${s}/${d}.csv`;}
async function importFootballDataSeason(env={},options={}){
  const kv=store(env);if(!kv?.get||!kv?.put)throw new Error('WORLD_ARCHIVE_STORE_REQUIRED');
  const season=text(options.season),division=text(options.division).toUpperCase();const url=buildFootballDataUrl(season,division);const fetchImpl=options.fetchImpl||fetch;
  const response=await fetchImpl(url,{headers:{accept:'text/csv,text/plain;q=0.9,*/*;q=0.1'}});if(!response?.ok){const error=new Error(`football_data_http_${response?.status||'unknown'}`);error.status=Number(response?.status)||null;throw error;}
  const csv=await response.text();if(!csv||!csv.includes('HomeTeam')||!csv.includes('AwayTeam'))throw new Error('FOOTBALL_DATA_CSV_INVALID');
  const result=await importFootballDataCsv(kv,csv,{competitionId:division,season,ingestedAt:new Date(Number(options.nowMs??Date.now())).toISOString()});
  return {...result,season,division,sourceUrl:url,bytes:csv.length};
}
module.exports={BASE_URL,ALLOWED_DIVISION,ALLOWED_SEASON,buildFootballDataUrl,importFootballDataSeason};
