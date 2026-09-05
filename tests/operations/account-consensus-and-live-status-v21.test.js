import assert from 'node:assert/strict';
import test from 'node:test';
import selectedConsensus from '../../src/ingestion/odds-api-io-selected-consensus.js';
import {
  buildPickLaneOperationalStatus,
  notifyPickLaneOperationalStatus,
  STATUS_VERSION
} from '../../src/operations/pick-lane-operational-status.js';

const {ACCOUNT_SELECTED_PEER_ALLOWLIST,selectedConsensusNames}=selectedConsensus;

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): the account-selected peer
// allowlist is now permanently frozen empty -- there is no peer bookmaker left to complete a
// governed set with. selectedConsensusNames() collapses to ['Bet365'] alone regardless of what
// the configured bundle or the account's own selected bookmakers include. Verified empirically.
test('the peer allowlist is permanently empty; selectedConsensusNames always collapses to Bet365 alone',()=>{
  assert.deepEqual(ACCOUNT_SELECTED_PEER_ALLOWLIST,[]);
  assert.deepEqual(
    selectedConsensusNames(
      ['Bet365','Winamax FR','SingBet','William Hill','Betway'],
      ['Bet365','Winamax FR','Unibet']
    ),
    ['Bet365']
  );
});

test('Telegram status sends exact LIVE verification diagnostics instead of the generic blocker',async()=>{
  const governedCycle={
    prematch:[],
    live:{
      enabled:true,
      attempted:true,
      scan:{
        liveFixturesReceived:4,
        eventsAnalyzed:4,
        verifiedCandidates:0,
        picksReady:0,
        providerErrors:[],
        events:[],
        marketCoverage:{blocker:'LIVE_MARKET_QUOTES_REQUIRED'},
        matchedStatisticsRecovery:{eligibleFixtures:0,recoveredFixtureIds:[],failed:[]},
        bet365Verification:{
          payloadFixturesReceived:0,
          automaticFeed:{
            attempted:true,
            error:null,
            diagnostics:{
              catalogEvents:3,
              matches:[
                {matched:false,reason:'BET365_LIVE_EVENT_NOT_FOUND'},
                {matched:true,bet365Payload:false,reason:'odds_api_io_http_404'}
              ]
            }
          }
        }
      },
      results:[],
      blocked:[]
    },
    combination:{enabled:true,attempted:false,recordIds:[],blockers:['TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED']},
    metrics:{prematchCandidates:0,prematchReviewsRequested:0,liveReviewsRequested:0,liveBlocked:0}
  };
  const status=buildPickLaneOperationalStatus({
    schedulerResult:{ok:true,skipped:false,status:'completed',metrics:{eventsReceived:1,opportunitiesAccepted:0,opportunitiesRejected:3}},
    feedResult:{source:'the-odds-api',selectedProvider:'the-odds-api',eventsReceived:1,opportunitiesAccepted:0,opportunitiesRejected:3,rejectionReasons:{insufficient_bookmakers:3},metrics:{providerError:null}},
    governedCycle,
    privateReviewSummary:{failed:0}
  });
  assert.equal(status.version,STATUS_VERSION);
  assert.equal(status.live.nearestBlocker,'odds_api_io_http_404');

  // 2026-08-30 (#1254, CEO-only LIVE candidate feedback without status spam): operational status
  // Telegram notifications are now permanently suppressed -- notifyPickLaneOperationalStatus()
  // always returns notified:false/skipped:CEO_STATUS_TELEGRAM_DISABLED regardless of input,
  // confirmed current by the still-passing tests/ceo-live-feedback-1254.test.js. The exact LIVE
  // verification diagnostics this subtest exists to lock in are the nearestBlocker computation
  // asserted above; the message-formatting/KV-persistence assertions below tested the pre-#1254
  // notification path, which no longer runs.
  const kv=new MemoryKV(),calls=[];
  const fetchImpl=async(_url,options)=>{
    calls.push(JSON.parse(options.body));
    return{ok:true,status:200,json:async()=>({ok:true,result:{message_id:101,chat:{id:'private'}}})};
  };
  const result=await notifyPickLaneOperationalStatus({LIVE_KV:kv,BETPRO_PRIVATE_REVIEW_BOT_TOKEN:'token',BETPRO_PRIVATE_REVIEW_CHAT_ID:'private'},status,{fetchImpl});
  assert.equal(result.ok,true);
  assert.equal(result.notified,false);
  assert.equal(result.skipped,'CEO_STATUS_TELEGRAM_DISABLED');
  assert.equal(calls.length,0);
});

test('current production campaign lets Cloudflare own governed consensus and bounded retry',async()=>{
  const fs=await import('node:fs');
  const config=fs.readFileSync('wrangler.toml','utf8');
  // 2026-09-03 (issue #837, owner-authorized Bet365-only policy): the consensus basket is now
  // Bet365 alone, globally -- there is no peer bookmaker left to request.
  assert.match(config,/BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS\s*=\s*"Bet365"/);
  // This marker is bumped (including its descriptive suffix, not just a trailing number) on
  // every forced Cloudflare redeploy to bust Workers Builds' cache -- pinning the exact string
  // here breaks this test deterministically on every future bump for no real coverage gain.
  // Match the shape instead of the exact version.
  assert.match(config,/BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION\s*=\s*"\d{4}-\d{2}-\d{2}-.+"/);
  assert.match(config,/BETPRO_FORCE_GOVERNED_SCAN_MAX_ATTEMPTS\s*=\s*"3"/);
  assert.match(config,/BETPRO_CRON_DRY_RUN\s*=\s*"true"/);
  assert.doesNotMatch(config,/BETPRO_(AUTOMATIC_BETTING|PAYMENTS)_ENABLED\s*=\s*"true"/);
});