import test from 'node:test';
import assert from 'node:assert/strict';
import {backfillRapidSportsSettledFair,skipKey,anchorKey} from '../../src/operations/rapid-sports-settled-backfill-fair.js';
import {PREFIX} from '../../src/operations/rapid-sports-settled-backfill.js';

function kvStore(){
  const map=new Map();
  return{
    async get(key){return map.has(key)?map.get(key):null;},
    async put(key,value){map.set(key,String(value));},
    map
  };
}

function settledEvents(prefix,count,day='2026-09-11T12:00:00.000Z'){
  return Array.from({length:count},(_,i)=>({
    id:`${prefix}-${i}`,
    home:`${prefix} Home ${i}`,
    away:`${prefix} Away ${i}`,
    date:day,
    status:'settled',
    league:{name:prefix==='tt'?'Setka Cup':'CS2 Test League'},
    scores:{home:3,away:1}
  }));
}

test('fair settled backfill resumes a full page with skip on the exact anchored window and advances only after final partial page',async()=>{
  const kv=kvStore(),eventUrls=[];
  const fetchImpl=async url=>{
    const u=new URL(url);
    if(u.pathname.endsWith('/sports'))return{ok:true,status:200,json:async()=>[
      {name:'Esports',slug:'esports'},
      {name:'Table Tennis',slug:'table-tennis'}
    ]};
    if(u.pathname.endsWith('/events')){
      eventUrls.push(u.toString());
      const skip=Number(u.searchParams.get('skip')||0);
      const sport=u.searchParams.get('sport');
      const prefix=sport==='table-tennis'?'tt':'es';
      return{ok:true,status:200,json:async()=>settledEvents(prefix,skip===0?100:7)};
    }
    throw new Error(`unexpected url ${url}`);
  };
  const env={BETPRO_ODDS_API_IO_KEY:'test',LIVE_KV:kv};
  const nowMs=Date.parse('2026-09-12T00:00:00.000Z');

  const first=await backfillRapidSportsSettledFair(env,{fetchImpl,nowMs,limit:100,lookbackDays:60,windowDays:1});
  assert.equal(first.ok,true);
  assert.equal(first.families.length,2);
  for(const family of ['ESPORTS','TABLE_TENNIS']){
    assert.equal(await kv.get(skipKey(family)),'100');
    assert.equal(await kv.get(`${PREFIX}${family.toLowerCase()}:history-window-cursor`),'0');
    assert.ok(await kv.get(anchorKey(family)));
    const row=first.families.find(x=>x.family===family);
    assert.equal(row.paginationContinues,true);
    assert.equal(row.nextSkip,100);
    assert.equal(row.nextWindowSlot,0);
  }
  assert.equal(eventUrls.slice(0,2).every(url=>new URL(url).searchParams.get('skip')==='0'),true);

  const laterMs=nowMs+20*60*1000;
  const second=await backfillRapidSportsSettledFair(env,{fetchImpl,nowMs:laterMs,limit:100,lookbackDays:60,windowDays:1});
  assert.equal(second.ok,true);
  for(const family of ['ESPORTS','TABLE_TENNIS']){
    assert.equal(await kv.get(skipKey(family)),'0');
    assert.equal(await kv.get(`${PREFIX}${family.toLowerCase()}:history-window-cursor`),'1');
    assert.equal(await kv.get(anchorKey(family)),'');
    const row=second.families.find(x=>x.family===family);
    assert.equal(row.paginationContinues,false);
    assert.equal(row.nextSkip,0);
    assert.equal(row.nextWindowSlot,1);
    assert.equal(row.windows[0].anchored,true);
  }
  assert.equal(eventUrls.slice(2,4).every(url=>new URL(url).searchParams.get('skip')==='100'),true);

  for(const sport of ['esports','table-tennis']){
    const firstUrl=new URL(eventUrls.find(url=>new URL(url).searchParams.get('sport')===sport&&new URL(url).searchParams.get('skip')==='0'));
    const secondUrl=new URL(eventUrls.find(url=>new URL(url).searchParams.get('sport')===sport&&new URL(url).searchParams.get('skip')==='100'));
    assert.equal(secondUrl.searchParams.get('from'),firstUrl.searchParams.get('from'));
    assert.equal(secondUrl.searchParams.get('to'),firstUrl.searchParams.get('to'));
  }
});
