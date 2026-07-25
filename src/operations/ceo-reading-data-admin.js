const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function clean(value){return String(value??'').trim();}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=clean(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?clean(bearer.slice(7)):clean(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=clean(left),b=clean(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
async function readJsonKey(store,key){if(!store?.get)return null;try{const raw=await store.get(key);if(raw===null||raw===undefined)return null;return typeof raw==='string'?JSON.parse(raw):raw;}catch{return null;}}
async function listShadowRecords(store){if(!store?.list||!store?.get)return[];const listed=await store.list({prefix:'betpro:shadow:picks:',limit:1000});const out=[];for(const item of listed?.keys||[]){if(item.name==='betpro:shadow:picks:latest')continue;try{const raw=await store.get(item.name);if(raw)out.push(JSON.parse(raw));}catch{}}return out;}
function metricBucket(name){return{name,picks:0,settled:0,wins:0,losses:0,voids:0,profitUnits:0,totalStakeUnits:0,avgOdds:0,avgClv:0,hitRate:null,roi:null,sampleStatus:'NO_SAMPLE'};}
function finalizeBucket(bucket,oddsSum,clvSum,clvCount){bucket.avgOdds=bucket.settled?Number((oddsSum/bucket.settled).toFixed(3)):0;bucket.avgClv=clvCount?Number((clvSum/clvCount).toFixed(4)):0;const decided=bucket.wins+bucket.losses;bucket.hitRate=decided?Number((bucket.wins/decided*100).toFixed(2)):null;bucket.roi=bucket.totalStakeUnits?Number((bucket.profitUnits/bucket.totalStakeUnits*100).toFixed(2)):null;bucket.profitUnits=Number(bucket.profitUnits.toFixed(3));bucket.sampleStatus=bucket.settled>=30?'RELIABLE':bucket.settled>=10?'DEVELOPING':'LOW_SAMPLE';return bucket;}
function performanceBy(records,selector){const map=new Map();for(const record of records){const name=clean(selector(record))||'Sin clasificar';if(!map.has(name))map.set(name,{bucket:metricBucket(name),oddsSum:0,clvSum:0,clvCount:0});const row=map.get(name),b=row.bucket;b.picks+=1;if(record.state!=='SETTLED'&&!record?.settlement?.settled)continue;b.settled+=1;b.totalStakeUnits+=1;const outcome=clean(record.outcome||record?.settlement?.outcome).toUpperCase();const odds=Number(record.odds??record.publication?.odds??0);if(Number.isFinite(odds)&&odds>1)row.oddsSum+=odds;if(outcome==='WON'){b.wins+=1;b.profitUnits+=Math.max(0,odds-1);}else if(outcome==='LOST'){b.losses+=1;b.profitUnits-=1;}else b.voids+=1;const clv=Number(record.clv??record?.settlement?.clv);if(Number.isFinite(clv)){row.clvSum+=clv;row.clvCount+=1;}}
return[...map.values()].map(row=>finalizeBucket(row.bucket,row.oddsSum,row.clvSum,row.clvCount)).sort((a,b)=>(b.roi??-999)-(a.roi??-999)||b.settled-a.settled);}
function coverFor(item={}){if(clean(item.coverUrl))return clean(item.coverUrl);const source=clean(item.sourceUrl);const gutenberg=source.match(/gutenberg\.org\/ebooks\/(\d+)/i);if(gutenberg)return`https://www.gutenberg.org/cache/epub/${gutenberg[1]}/pg${gutenberg[1]}.cover.medium.jpg`;if(/openintro\.org/i.test(source))return'https://www.openintro.org/img/logo/book-os.png';return null;}
function virtualCover(item={}){const hue=[...clean(item.id||item.title)].reduce((a,c)=>a+c.charCodeAt(0),0)%360;return{kind:'GENERATED_STYLE',background:`linear-gradient(145deg,hsl(${hue} 62% 34%),hsl(${(hue+42)%360} 58% 18%))`,title:clean(item.title),creator:clean(item.creator),mark:'BETPRO LIBRARY'};}
export async function handleCeoReadingDataAdmin(request,env={}){
 if(request.method!=='GET')return json({ok:false,error:'method_not_allowed'},405);
 if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized'},401);
 const path=new URL(request.url).pathname;
 if(path==='/api/admin/bible/sections'){
  const sections=await readJsonKey(env.LIVE_KV,'betpro:bible:sections');
  const normalized=Array.isArray(sections)?sections:Object.entries(sections||{}).map(([id,value])=>({id,...(value&&typeof value==='object'?value:{content:String(value??'')})}));
  return json({ok:true,readOnly:true,total:normalized.length,sections:normalized,safety:{externalEffectsExecuted:false}});
 }
 if(path==='/api/admin/library/shelves'){
  const registry=await readJsonKey(env.LIVE_KV,'betpro:knowledge:registry')||[];
  const items=(Array.isArray(registry)?registry:[]).map(item=>({...item,coverUrl:coverFor(item),virtualCover:coverFor(item)?null:virtualCover(item)}));
  const shelves={books:items.filter(i=>/book|textbook|handbook/i.test(clean(i.type))),courses:items.filter(i=>/course/i.test(clean(i.type))),datasets:items.filter(i=>/dataset|graph|data/i.test(clean(i.type))),rules:items.filter(i=>/rules|official|reference/i.test(clean(i.type))),other:items.filter(i=>!/book|textbook|handbook|course|dataset|graph|data|rules|official|reference/i.test(clean(i.type)))};
  return json({ok:true,readOnly:true,total:items.length,shelves,rightsPolicy:'REFERENCE_ONLY_UNTIL_RIGHTS_VERIFIED'});
 }
 if(path==='/api/admin/stats/performance'){
  const records=await listShadowRecords(env.LIVE_KV);
  const overall=performanceBy(records,()=> 'Todas las ligas')[0]||metricBucket('Todas las ligas');
  return json({ok:true,readOnly:true,generatedAt:new Date().toISOString(),overall,byLeague:performanceBy(records,r=>r.publication?.competition),byTeam:performanceBy(records,r=>[r.publication?.homeTeam,r.publication?.awayTeam].filter(Boolean).join(' / ')),byMarket:performanceBy(records,r=>r.market||r.publication?.market),rules:{unitStake:1,minReliableSample:30,minDevelopingSample:10,profitabilityNotGuaranteed:true,selectionMustNotUseHitRateAlone:true}});
 }
 return json({ok:false,error:'not_found'},404);
}
export default{handleCeoReadingDataAdmin};