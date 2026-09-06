'use strict';

const DEFAULT_TARGET_DAILY_CREDITS = 6000;
const MIN_RESERVE_CREDITS = 250;

function int(value, fallback=0){const n=Number(value);return Number.isFinite(n)?Math.max(0,Math.floor(n)):fallback;}

function usageState(headers={}){
  const remaining=int(headers['x-requests-remaining'] ?? headers.get?.('x-requests-remaining'));
  const used=int(headers['x-requests-used'] ?? headers.get?.('x-requests-used'));
  const last=int(headers['x-requests-last'] ?? headers.get?.('x-requests-last'));
  return {remaining,used,last};
}

function targetDailyCredits({remainingCredits,daysUntilReset,targetDailyCredits=DEFAULT_TARGET_DAILY_CREDITS,reserve=MIN_RESERVE_CREDITS}={}){
  const remaining=Math.max(0,int(remainingCredits)-int(reserve));
  const days=Math.max(1,int(daysUntilReset,1));
  return Math.min(int(targetDailyCredits,DEFAULT_TARGET_DAILY_CREDITS),Math.ceil(remaining/days));
}

function classifyResearchPriority({live=false,kickoffMinutes=null,hasDeepMarkets=false,hasHistoricalGap=false,modelCoverageGap=false}={}){
  if(live&&modelCoverageGap)return 100;
  if(live)return 95;
  if(Number.isFinite(Number(kickoffMinutes))&&Number(kickoffMinutes)<=180&&modelCoverageGap)return 90;
  if(hasDeepMarkets&&modelCoverageGap)return 80;
  if(hasHistoricalGap)return 65;
  if(modelCoverageGap)return 55;
  return 20;
}

function shouldSpend({remainingCredits,dailySpent,dailyTarget,cost=1,priority=0,reserve=MIN_RESERVE_CREDITS}={}){
  const remaining=int(remainingCredits),spent=int(dailySpent),target=int(dailyTarget),c=Math.max(1,int(cost,1));
  if(remaining-c<int(reserve))return false;
  if(spent+c>target)return false;
  return Number(priority)>=50;
}

function planMarketBatches(markets=[],maxMarketsPerBatch=10){
  const unique=[...new Set((Array.isArray(markets)?markets:[]).map(x=>String(x||'').trim()).filter(Boolean))];
  const size=Math.max(1,int(maxMarketsPerBatch,10));
  const out=[];
  for(let i=0;i<unique.length;i+=size)out.push(unique.slice(i,i+size));
  return out;
}

module.exports={DEFAULT_TARGET_DAILY_CREDITS,MIN_RESERVE_CREDITS,usageState,targetDailyCredits,classifyResearchPriority,shouldSpend,planMarketBatches};
