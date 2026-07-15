const DEFAULT_DOMAINS = Object.freeze([
  'competitions','seasons','teams','venues','coaches','players','squads','fixtures','lineups',
  'events','team_statistics','player_statistics','injuries','suspensions','transfers','head_to_head',
  'standings','referees','weather','odds_history','bet365_reference'
]);

const TIER_WEIGHT = Object.freeze({ TIER_1:100, TIER_2:70, TIER_3:40, TIER_4:20 });

function text(value){ return String(value ?? '').trim(); }
function finite(value){ return Number.isFinite(Number(value)); }
function iso(value){ const ms=Date.parse(value||''); return Number.isFinite(ms) ? new Date(ms).toISOString() : null; }

export function normalizeCoverageTarget(input={}) {
  const country=text(input.country);
  const competitionId=text(input.competitionId);
  const season=text(input.season);
  const tier=TIER_WEIGHT[input.tier] ? input.tier : 'TIER_4';
  const domains=[...new Set((Array.isArray(input.domains)?input.domains:DEFAULT_DOMAINS).map(text).filter(Boolean))];
  const blockers=[];
  if(!country) blockers.push('COUNTRY_REQUIRED');
  if(!competitionId) blockers.push('COMPETITION_REQUIRED');
  if(!season) blockers.push('SEASON_REQUIRED');
  if(domains.length===0) blockers.push('DOMAINS_REQUIRED');
  return {
    valid:blockers.length===0,
    key:[country,competitionId,season].map(v=>v.toLowerCase().replace(/[^a-z0-9]+/g,'-')).join(':'),
    country,competitionId,season,tier,domains,
    priority:TIER_WEIGHT[tier],
    active:input.active!==false,
    blockers
  };
}

export function certifyHistoricalSource(input={}) {
  const provider=text(input.provider);
  const sourceRef=text(input.sourceRef);
  const licence=text(input.licence);
  const observedAt=iso(input.observedAt);
  const permitted=input.permitted===true;
  const domains=[...new Set((Array.isArray(input.domains)?input.domains:[]).map(text).filter(Boolean))];
  const blockers=[];
  if(!provider) blockers.push('PROVIDER_REQUIRED');
  if(!sourceRef) blockers.push('SOURCE_REFERENCE_REQUIRED');
  if(!licence) blockers.push('LICENCE_REQUIRED');
  if(!permitted) blockers.push('SOURCE_NOT_PERMITTED');
  if(!observedAt) blockers.push('SOURCE_TIMESTAMP_REQUIRED');
  if(domains.length===0) blockers.push('SOURCE_DOMAINS_REQUIRED');
  return { certified:blockers.length===0,provider,sourceRef,licence,permitted,observedAt,domains,blockers };
}

export function buildWorldIngestionPlan(input={}) {
  const dailyBudget=Math.max(0,Number(input.dailyBudget)||0);
  const reserveForLive=Math.max(0,Math.min(dailyBudget,Number(input.reserveForLive)||0));
  const available=Math.max(0,dailyBudget-reserveForLive);
  const targets=(Array.isArray(input.targets)?input.targets:[]).map(normalizeCoverageTarget).filter(t=>t.valid&&t.active);
  const sources=(Array.isArray(input.sources)?input.sources:[]).map(certifyHistoricalSource).filter(s=>s.certified);
  const coverage=input.coverage&&typeof input.coverage==='object'?input.coverage:{};
  const tasks=[];
  for(const target of targets){
    const current=coverage[target.key]&&typeof coverage[target.key]==='object'?coverage[target.key]:{};
    for(const domain of target.domains){
      if(current[domain]===true) continue;
      const candidates=sources.filter(source=>source.domains.includes(domain));
      if(candidates.length===0){
        tasks.push({ targetKey:target.key,domain,status:'BLOCKED',reason:'NO_CERTIFIED_SOURCE',priority:target.priority });
        continue;
      }
      tasks.push({ targetKey:target.key,domain,status:'READY',provider:candidates[0].provider,sourceRef:candidates[0].sourceRef,priority:target.priority });
    }
  }
  tasks.sort((a,b)=>b.priority-a.priority||a.targetKey.localeCompare(b.targetKey)||a.domain.localeCompare(b.domain));
  let remaining=available;
  const scheduled=[];
  const deferred=[];
  for(const task of tasks){
    if(task.status!=='READY'){ deferred.push(task); continue; }
    const cost=1;
    if(remaining>=cost){ scheduled.push({...task,estimatedRequests:cost}); remaining-=cost; }
    else deferred.push({...task,reason:'DAILY_BUDGET_EXHAUSTED'});
  }
  return {
    version:'world-football-ingestion-plan-v1',
    ready:dailyBudget>0&&targets.length>0&&sources.length>0,
    budget:{ dailyBudget,reserveForLive,available,scheduledRequests:available-remaining,remaining },
    counts:{ targets:targets.length,certifiedSources:sources.length,tasks:tasks.length,scheduled:scheduled.length,deferred:deferred.length },
    scheduled,deferred,
    safety:{ publish:false,telegram:false,x:false,betting:false,payments:false,humanReviewRequired:true }
  };
}

export function summarizeWorldCoverage(input={}) {
  const targets=(Array.isArray(input.targets)?input.targets:[]).map(normalizeCoverageTarget).filter(t=>t.valid&&t.active);
  const coverage=input.coverage&&typeof input.coverage==='object'?input.coverage:{};
  let expected=0,complete=0;
  const gaps=[];
  for(const target of targets){
    const current=coverage[target.key]&&typeof coverage[target.key]==='object'?coverage[target.key]:{};
    for(const domain of target.domains){
      expected+=1;
      if(current[domain]===true) complete+=1;
      else gaps.push({targetKey:target.key,domain,tier:target.tier});
    }
  }
  const ratio=expected>0?complete/expected:0;
  return { certified:expected>0&&ratio>=0.98,expected,complete,ratio,gaps,blockers:expected===0?['WORLD_CATALOG_EMPTY']:ratio<0.98?['WORLD_COVERAGE_BELOW_98_PERCENT']:[] };
}

export default { normalizeCoverageTarget,certifyHistoricalSource,buildWorldIngestionPlan,summarizeWorldCoverage };
