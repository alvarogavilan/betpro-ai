const test=require('node:test');
const assert=require('node:assert/strict');
const feed=require('../../src/ingestion/feed-pipeline');
const selections=['home','draw','away'];
test('fresh exact Bet365 references become the sole governed price source',()=>{
  const now=Date.now(), quoteTime=new Date(now-60_000).toISOString(), betTime=new Date(now-45_000).toISOString(), kickoff=new Date(now+3*60*60*1000).toISOString();
  function row(bookmaker,selection,odd,bet365Odd){return{eventId:'evt-1',sport:'football',competition:'La Liga',startTime:kickoff,kickoff,homeTeam:'Real Betis',awayTeam:'Girona',market:'match_winner',family:'match_winner',period:'full_match',line:null,selection,odd,entryOdd:odd,currentOdd:odd,bookmaker,provider:bookmaker,quoteTimestamp:quoteTime,status:'PRE_MATCH',bet365Reference:{eventId:'evt-1',bookmaker:'Bet365',market:'match_winner',family:'match_winner',period:'full_match',line:null,selection,decimalOdd:bet365Odd,quoteTimestamp:betTime}};}
  const items=[],p=[2.20,3.35,3.45],u=[2.18,3.30,3.50],b=[2.15,3.25,3.55];
  selections.forEach((selection,i)=>{items.push(row('Pinnacle',selection,p[i],b[i]));items.push(row('Unibet',selection,u[i],b[i]));});
  const enriched=feed.appendBet365ReferenceQuotes(items),rejected=[],out=feed.buildMarketConsensus(enriched,rejected,now);
  assert.equal(enriched.filter(x=>String(x.bookmaker).toLowerCase()==='bet365').length,3);
  assert.equal(out.length,3);
  assert.equal(out.every(x=>x.consensusTrace?.validBookmakers===1),true);
  assert.equal(out.every(x=>x.bookmaker==='Bet365'),true);
  assert.equal(out.every(x=>x.availableOdds?.length===1&&x.availableOdds[0].bookmaker==='Bet365'),true);
  assert.equal(rejected.some(x=>x.reason==='insufficient_bookmakers'),false);
});

// 2026-09-10 (P0, real production evidence: 4,623 real stale_quote rejections in a single cycle
// with Bet365 fallback recovery returning 0 joined rows): appendBet365ReferenceQuotes seeds its
// dedup `seen` set from every native bet365-bookmaker row in the input BEFORE any freshness check.
// When a candidate is itself a stale native Bet365 row (its own top-level quoteTimestamp is too
// old) but enrichWithBet365 has since attached a genuinely fresh bet365Reference (recovered via
// API-Football/odds-api.io), the derived fresh quote collides on the exact same dedupKey
// (eventId+market+selection+bookmaker) as the stale native row already counted into `seen` --
// so the fresh quote is silently dropped and only the stale one survives into buildMarketConsensus,
// where it is rejected as stale_quote even though a fresh, valid exact quote was available.
test('a fresh recovered Bet365 reference must survive over a stale native Bet365 quote sharing the same exact identity',()=>{
  const now=Date.now(), staleTime=new Date(now-20*60*1000).toISOString(), freshTime=new Date(now-60*1000).toISOString(), kickoff=new Date(now+3*60*60*1000).toISOString();
  const staleOdd=2.10, freshOdd=2.35;
  const item={eventId:'evt-eclipse',sport:'football',competition:'Premier League',startTime:kickoff,kickoff,homeTeam:'Arsenal',awayTeam:'Chelsea',market:'match_winner',family:'match_winner',period:'full_match',line:null,selection:'home',odd:staleOdd,entryOdd:staleOdd,currentOdd:staleOdd,bookmaker:'Bet365',provider:'Bet365',quoteTimestamp:staleTime,status:'PRE_MATCH',bet365Reference:{eventId:'evt-eclipse',bookmaker:'Bet365',market:'match_winner',family:'match_winner',period:'full_match',line:null,selection:'home',decimalOdd:freshOdd,quoteTimestamp:freshTime,source:'odds_api_io_recovery'}};
  const enriched=feed.appendBet365ReferenceQuotes([item]);
  const bet365Quotes=enriched.filter(x=>String(x.bookmaker).toLowerCase()==='bet365');
  assert.equal(bet365Quotes.length,1,'exactly one Bet365 quote must survive for this identity');
  assert.equal(bet365Quotes[0].odd,freshOdd,'the fresher recovered quote must survive, not the stale native one');
  assert.equal(bet365Quotes[0].quoteTimestamp,freshTime);
  const rejected=[],out=feed.buildMarketConsensus(enriched,rejected,now);
  assert.equal(rejected.some(x=>x.reason==='stale_quote'),false,'the surviving fresh quote must not be rejected as stale');
});

test('the freshest of several colliding Bet365 candidates always wins, regardless of arrival order',()=>{
  const now=Date.now(), kickoff=new Date(now+3*60*60*1000).toISOString();
  function nativeRow(ageMs,odd){return{eventId:'evt-multi',sport:'football',competition:'Serie A',startTime:kickoff,kickoff,homeTeam:'Roma',awayTeam:'Lazio',market:'match_winner',family:'match_winner',period:'full_match',line:null,selection:'home',odd,entryOdd:odd,currentOdd:odd,bookmaker:'Bet365',provider:'Bet365',quoteTimestamp:new Date(now-ageMs).toISOString(),status:'PRE_MATCH'};}
  const oldest=nativeRow(30*60*1000,2.00), middle=nativeRow(10*60*1000,2.05), freshest=nativeRow(30*1000,2.40);
  for(const order of[[oldest,middle,freshest],[freshest,middle,oldest],[middle,oldest,freshest]]){
    const enriched=feed.appendBet365ReferenceQuotes(order);
    const bet365Quotes=enriched.filter(x=>String(x.bookmaker).toLowerCase()==='bet365');
    assert.equal(bet365Quotes.length,1);
    assert.equal(bet365Quotes[0].odd,freshest.odd,'the freshest candidate must win regardless of input order');
  }
});
