import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runPrivateWarehouseBackfillStep,
  getPrivateWarehouseBackfillState,
  deferFailedLane
} from '../src/intelligence/private-football-warehouse-backfill.js';

function kv(){
  const data=new Map();
  return{
    async get(key){return data.get(key)??null;},
    async put(key,value){data.set(key,value);}
  };
}

const seasonFixture={
  fixture:{id:700,date:'2026-01-01T20:00:00Z',status:{short:'FT'},venue:{id:9,name:'Stadium'}},
  league:{id:140,name:'League',country:'Spain',season:2026,round:'1'},
  teams:{home:{id:1,name:'Alpha'},away:{id:2,name:'Beta'}},
  goals:{home:2,away:1},
  score:{halftime:{home:1,away:0},fulltime:{home:2,away:1}}
};

test('failed rich-detail task remains queued until the data is persisted',async()=>{
  const LIVE_KV=kv();
  const env={
    LIVE_KV,
    BETPRO_API_FOOTBALL_KEY:'secret',
    BETPRO_PRIVATE_WAREHOUSE_BACKFILL_ENABLED:'true',
    BETPRO_PRIVATE_WAREHOUSE_BACKFILL_MAX_REQUESTS_PER_CYCLE:'3'
  };
  let detailAttempts=0;
  const requestRows=async({url})=>{
    const parsed=new URL(url);
    if(parsed.pathname.endsWith('/leagues'))return[{
      league:{id:140,name:'League',type:'League'},
      country:{name:'Spain'},
      seasons:[{year:2026,current:true,coverage:{fixtures:{events:true,lineups:true,statistics_fixtures:true},players:false}}]
    }];
    if(parsed.pathname.endsWith('/players/squads'))return[{team:{id:Number(parsed.searchParams.get('team')),name:'Team'},players:[]}];
    if(parsed.pathname.endsWith('/transfers'))return[];
    if(parsed.searchParams.has('ids')){
      detailAttempts+=1;
      if(detailAttempts===1)throw new Error('temporary provider failure');
      return[{...seasonFixture,events:[{type:'Goal'}],lineups:[],statistics:[],players:[]}];
    }
    return[seasonFixture];
  };

  const first=await runPrivateWarehouseBackfillStep(env,{nowMs:1_788_000_000_000,requestRows});
  assert.equal(first.ok,true);
  assert.equal(first.progress.failedAttempts,1);
  assert.equal(first.progress.pending.detail,1);
  assert.equal(first.progress.complete,false);

  const afterFailure=await getPrivateWarehouseBackfillState(env);
  assert.equal(afterFailure.detailQueue.length,1);
  assert.equal(afterFailure.completed.detail,0);

  const second=await runPrivateWarehouseBackfillStep(env,{nowMs:1_788_000_900_000,requestRows});
  assert.equal(second.ok,true);
  const afterRetry=await getPrivateWarehouseBackfillState(env);
  assert.equal(detailAttempts,2);
  assert.equal(afterRetry.detailQueue.length,0);
  assert.equal(afterRetry.completed.detail,1);
  assert.equal(afterRetry.complete,false);
  assert.ok(afterRetry.pendingWork>0);
});


test('a retained failed child rotates behind healthy work instead of starving the lane',()=>{
  const state={
    cursor:0,
    targets:[{leagueId:1,season:2026}],
    laneCursor:1,
    detailQueue:[{ids:['bad']},{ids:['good']}],
    playerQueue:[],
    teamQueue:[]
  };
  deferFailedLane(state,'detail',new Error('temporary failure'),1_788_000_000_000);
  assert.deepEqual(state.detailQueue[0].ids,['good']);
  assert.deepEqual(state.detailQueue[1].ids,['bad']);
  assert.equal(state.detailQueue[1].retry.attempts,1);
  assert.equal(state.laneCursor,2);
  assert.equal(state.lastFailure.lane,'detail');
});
