const base=require('./bet365-market-normalizer-base.js');

function clean(value){return String(value??'').trim();}
function normalized(value){return clean(value).toUpperCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim();}
function rewriteObservedRawMarket(market={}){
  const label=normalized(market?.name??market?.market??market?.label);
  if(!label)return market;
  let name=null,period=null;
  if(label==='CORNERS TOTALS'){name='Total Corners';}
  else if(label==='CORNERS TOTALS HT'){name='Total Corners';period='HT';}
  else if(label==='CORNERS SPREAD'){name='Asian Corners';}
  else if(label==='CORNER HANDICAP'){name='Asian Corners';}
  else if(label==='ML HT'){name='ML';period='HT';}
  else if(label==='ML 2H'){name='ML';period='2H';}
  if(!name)return market;
  return{...market,name,market:name,label:name,period:period||market.period};
}
function canonicalFamily(...values){
  const synthetic=rewriteObservedRawMarket({name:values.filter(Boolean).join(' ')});
  return base.canonicalFamily(synthetic.name,synthetic.group,synthetic.category);
}
function normalizeBet365MarketRows(markets=[],options={}){
  return base.normalizeBet365MarketRows((Array.isArray(markets)?markets:[]).map(rewriteObservedRawMarket),options);
}

module.exports={...base,rewriteObservedRawMarket,canonicalFamily,normalizeBet365MarketRows};
