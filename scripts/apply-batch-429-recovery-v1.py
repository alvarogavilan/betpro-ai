from pathlib import Path

path = Path('src/ingestion/odds-api-io-selected-consensus.js')
source = path.read_text()
old = """        if(reason==='odds_api_io_http_429')discovery.rateLimited=true;
        if(reason==='odds_api_io_http_401'||reason==='odds_api_io_http_403')discovery.capabilityBlocked=true;
        if(!discovery.rateLimited&&!discovery.capabilityBlocked)continue;
"""
new = """        if(reason==='odds_api_io_http_429'){
          discovery.rateLimited=true;
          const recoveryCandidates=scanCandidates.slice(offset).sort((left,right)=>{
            const leftBooks=bookmakerSet(left?.odds||[],adapter),rightBooks=bookmakerSet(right?.odds||[],adapter);
            const leftScore=(leftBooks.has('bet365')?100:0)+leftBooks.size;
            const rightScore=(rightBooks.has('bet365')?100:0)+rightBooks.size;
            return rightScore-leftScore;
          });
          for(const recoveryEvent of recoveryCandidates){
            if(discovery.apiFootballThirdSourceAttempts>=thirdSourceAttemptLimit)break;
            discovery.apiFootballThirdSourceAttempts++;
            const existing=[...bookmakerSet(recoveryEvent.odds||[],adapter)];
            const third=await fetchApiFootballThirdBookmaker(env,fetchImpl,nowMs,recoveryEvent,existing);
            discovery.apiFootballThirdBookmaker=third.diagnostics;
            discovery.apiFootballThirdBookmakers.push({eventId:recoveryEvent.id||null,...attemptContext(recoveryEvent),maxQuoteAgeSeconds:ageSeconds(third.diagnostics?.maxQuoteAgeMs),...third.diagnostics});
            if(third.event){
              const candidate={...recoveryEvent,...third.event,odds:adapter.mergeConsensusOdds(Array.isArray(recoveryEvent?.odds)?recoveryEvent.odds:[],third.odds)};
              const consensus=adapter.governedConsensusMarket(candidate.odds);
              if(consensus){accepted.push(acceptedCandidate(adapter,recoveryEvent,candidate,consensus));discovery.eventsAccepted=1;discovery.acceptedMarket=consensus.market;break;}
            }
            if(third.diagnostics?.rateLimited)break;
          }
        }
        if(reason==='odds_api_io_http_401'||reason==='odds_api_io_http_403')discovery.capabilityBlocked=true;
        if(!discovery.rateLimited&&!discovery.capabilityBlocked)continue;
"""
if old not in source:
    raise SystemExit('target batch catch block not found')
path.write_text(source.replace(old, new, 1))
