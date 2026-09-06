import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_MARKETS,
  selectedMarkets,
  buildBet365WebSocketUrl,
  safeWelcome,
  probeBet365WebSocketAccess,
  readBet365WebSocketCapability
} from '../../src/ingestion/odds-api-io-bet365-websocket-capability.js';

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}
class FakeSocket{
  constructor(){this.listeners=new Map();this.closed=false;}
  addEventListener(type,handler){if(!this.listeners.has(type))this.listeners.set(type,[]);this.listeners.get(type).push(handler);}
  emit(type,event){for(const handler of this.listeners.get(type)||[])handler(event);}
  close(){this.closed=true;}
}

test('caps websocket markets at provider maximum and never emits the API key in returned status',async()=>{
  const rows=Array.from({length:30},(_,i)=>`Market-${i}`);
  assert.equal(selectedMarkets({},rows).length,MAX_MARKETS);
  const {url,markets}=buildBet365WebSocketUrl({BETPRO_ODDS_API_IO_KEY:'secret-key'},{markets:rows,status:'prematch'});
  const parsed=new URL(url);
  assert.equal(parsed.protocol,'wss:');
  assert.equal(parsed.hostname,'api.odds-api.io');
  assert.equal(parsed.searchParams.get('sport'),'football');
  assert.equal(parsed.searchParams.get('status'),'prematch');
  assert.equal(markets.length,20);
});

test('accepts a welcome only when Bet365 is in the selected bookmaker set and persists safe status',async()=>{
  const kv=new MemoryKV();
  let socket;
  const promise=probeBet365WebSocketAccess({BETPRO_ODDS_API_IO_KEY:'secret-key',LIVE_KV:kv},{
    nowMs:Date.parse('2026-09-07T00:00:00Z'),
    timeoutMs:2000,
    createSocket:()=>{socket=new FakeSocket();return socket;}
  });
  queueMicrotask(()=>socket.emit('message',{data:JSON.stringify({type:'welcome',bookmakers:['Bet365'],sport_filter:['Football'],status_filter:'prematch',market_filter:['ML','Spread','Totals'],connected_at:'2026-09-07T00:00:00Z'})}));
  const result=await promise;
  assert.equal(result.enabled,true);
  assert.equal(result.ok,true);
  assert.equal(JSON.stringify(result).includes('secret-key'),false);
  const saved=await readBet365WebSocketCapability({LIVE_KV:kv});
  assert.equal(saved.enabled,true);
  assert.deepEqual(saved.welcome.bookmakers,['Bet365']);
  assert.equal(socket.closed,true);
});

test('does not call a welcome without Bet365 an enabled stream',()=>{
  const safe=safeWelcome({type:'welcome',bookmakers:['OtherBook'],market_filter:['ML']});
  assert.deepEqual(safe.bookmakers,['OtherBook']);
  assert.deepEqual(safe.marketFilter,['ML']);
});
