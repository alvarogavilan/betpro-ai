import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync,readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  LIVE_REQUIRED_BOOKMAKER,
  LIVE_MINIMUM_BOOKMAKERS_REQUIRED,
  LIVE_PEER_DEPTH_OPTIONAL,
  evaluateLiveBookmakerPolicy
} from '../src/policy/live-policy.js';

function javascriptFiles(root){
  return readdirSync(root,{withFileTypes:true}).flatMap(entry=>{
    const path=join(root,entry.name);
    return entry.isDirectory()?javascriptFiles(path):entry.isFile()&&entry.name.endsWith('.js')?[path]:[];
  });
}

test('executable LIVE authority is Bet365-only and peers never block',()=>{
  assert.equal(LIVE_REQUIRED_BOOKMAKER,'Bet365');
  assert.equal(LIVE_MINIMUM_BOOKMAKERS_REQUIRED,1);
  assert.equal(LIVE_PEER_DEPTH_OPTIONAL,true);

  const onlyBet365=evaluateLiveBookmakerPolicy([{bookmaker:'Bet365',decimalOdd:1.75}]);
  assert.equal(onlyBet365.ok,true);
  assert.equal(onlyBet365.minimumBookmakersRequired,1);
  assert.equal(onlyBet365.peerDepthOptional,true);

  const peersWithoutBet365=evaluateLiveBookmakerPolicy([{bookmaker:'William Hill'},{bookmaker:'Betway'}]);
  assert.equal(peersWithoutBet365.ok,false);
  assert.deepEqual(peersWithoutBet365.blockers,['BET365_VERIFICATION_REQUIRED']);
});

test('all executable source is free of forbidden LIVE peer-count gates',()=>{
  const forbidden=[
    ['THREE','BOOKMAKER','CONSENSUS','REQUIRED'].join('_'),
    'MIN_LIVE_BOOKMAKERS=3',
    'minimumBookmakersRequired:3',
    'peerDepthOptional:false'
  ];
  const offenders=[];
  for(const path of javascriptFiles('src')){
    const compact=readFileSync(path,'utf8').replaceAll(/\s+/g,'');
    for(const token of forbidden){
      if(compact.includes(token))offenders.push(`${path}: ${token}`);
    }
  }
  assert.deepEqual(offenders,[]);
});

test('runtime config and written authority mirror executable Bet365-only policy',()=>{
  const source=readFileSync('src/orchestration/governed-pick-review-cycle.js','utf8');
  const config=readFileSync('wrangler.toml','utf8');
  const authority=readFileSync('docs/LIVE_POLICY_AUTHORITY.md','utf8');

  assert.match(source,/evaluateLiveBookmakerPolicy\(quotes\)/);
  assert.doesNotMatch(source,/bookmakerCount\s*<\s*3/);
  assert.match(config,/BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS = "Bet365"/);
  assert.match(authority,/minimumBookmakersRequired: 1/);
  assert.match(authority,/peerDepthOptional: true/);
});
