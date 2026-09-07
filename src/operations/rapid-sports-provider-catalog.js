const BASE_URL='https://api.odds-api.io/v3';
const text=v=>String(v??'').trim();
const lower=v=>text(v).toLowerCase();
const compact=v=>lower(v).replace(/[^a-z0-9]+/g,'');
function classifyRapidSport(row={}){const hay=compact(`${row.name||''} ${row.slug||row.key||row.id||''}`);if(hay.includes('esport'))return'ESPORTS';if(hay.includes('tabletennis')||hay.includes('pingpong'))return'TABLE_TENNIS';return null;}
async function fetchRapidSportsCatalog(options={}){const fetchImpl=options.fetchImpl||fetch;const r=await fetchImpl(`${BASE_URL}/sports`,{headers:{accept:'application/json'}});let body=null;try{body=await r.json();}catch{}if(!r?.ok)return{ok:false,httpStatus:Number(r?.status)||null,reason:`odds_api_io_http_${r?.status||'unknown'}`,sports:[]};const rows=Array.isArray(body)?body:Array.isArray(body?.sports)?body.sports:[],sports=[];for(const row of rows){const family=classifyRapidSport(row);if(!family)continue;sports.push({family,name:text(row.name||row.title||row.label),sportKey:text(row.slug||row.key||row.id||row.sport),raw:row});}return{ok:true,httpStatus:Number(r.status)||200,sports};}
export{BASE_URL,classifyRapidSport,fetchRapidSportsCatalog};
export default{fetchRapidSportsCatalog};
