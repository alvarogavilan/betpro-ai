const test=require('node:test');
const assert=require('node:assert/strict');

async function build(status){
  const {buildPickStatusObservability}=await import('../src/operations/pick-status-observability.js');
  return buildPickStatusObservability(status);
}

function provider(result,name){return result.providers.find(item=>item.provider===name);}

test('LIVE rate-limit with zero catalog/payload reports governed cache recovery MISS',async()=>{
  const result=await build({
    pickLanes:{
      prematch:{attempted:false},
      live:{
        attempted:true,
        fixturesReceived:12,
        bet365CatalogEvents:0,
        bet365PayloadFixtures:0,
        nearestBlocker:'ODDS_API_IO_RATE_LIMITED'
      }
    }
  });
  const cache=provider(result,'CACHE');
  assert.equal(cache.attempted,true);
  assert.equal(cache.response,'MISS');
  assert.equal(cache.requestCount,0);
  assert.equal(cache.cacheUsed,false);
  assert.equal(cache.freshDataObtained,false);
  assert.equal(cache.rateLimit,null);
});

test('normal LIVE cycle does not claim a cache recovery attempt',async()=>{
  const result=await build({
    pickLanes:{
      prematch:{attempted:false},
      live:{
        attempted:true,
        fixturesReceived:2,
        bet365CatalogEvents:2,
        bet365MatchedFixtures:0,
        bet365PayloadFixtures:0,
        nearestBlocker:'BET365_LIVE_EVENT_NOT_FOUND'
      }
    }
  });
  const cache=provider(result,'CACHE');
  assert.equal(cache.attempted,false);
  assert.equal(cache.response,'NOT_ATTEMPTED');
  assert.equal(cache.requestCount,0);
  assert.equal(cache.cacheUsed,false);
});

test('rate-limited LIVE with surviving catalog does not invent a cache hit',async()=>{
  const result=await build({
    pickLanes:{
      prematch:{attempted:false},
      live:{
        attempted:true,
        fixturesReceived:3,
        bet365CatalogEvents:2,
        bet365PayloadFixtures:0,
        nearestBlocker:'ODDS_API_IO_RATE_LIMITED'
      }
    }
  });
  const cache=provider(result,'CACHE');
  assert.equal(cache.attempted,true);
  assert.equal(cache.response,'ATTEMPTED');
  assert.equal(cache.cacheUsed,false);
  assert.equal(cache.freshDataObtained,false);
});

test('generic PREMATCH quoted markets do not imply an odds-api.io request',async()=>{
  const result=await build({
    pickLanes:{
      prematch:{
        attempted:true,
        eventsReceived:30,
        quotedMarkets:120,
        nearestBlocker:'stale_quote'
      },
      live:{attempted:false}
    }
  });
  const oddsApiIo=provider(result,'ODDS_API_IO');
  assert.equal(oddsApiIo.attempted,false);
  assert.equal(oddsApiIo.response,'NOT_ATTEMPTED');
});

test('explicit PREMATCH Bet365 recovery marks odds-api.io attempted',async()=>{
  const result=await build({
    pickLanes:{
      prematch:{
        attempted:true,
        eventsReceived:30,
        quotedMarkets:0,
        bet365ReferenceRecovery:{requested:true,joined:0,rateLimited:false}
      },
      live:{attempted:false}
    }
  });
  const oddsApiIo=provider(result,'ODDS_API_IO');
  assert.equal(oddsApiIo.attempted,true);
  assert.equal(oddsApiIo.response,'OK');
});
