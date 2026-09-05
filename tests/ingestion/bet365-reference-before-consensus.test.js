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
