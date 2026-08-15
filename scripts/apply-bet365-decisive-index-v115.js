const fs = require('node:fs');
const path = 'src/ingestion/feed-pipeline.js';
let s = fs.readFileSync(path, 'utf8');

const replacement = `function buildBet365DecisivePotentialIndex(accepted=[]){
  const byEvent=new Map();
  for(const row of accepted){
    const eventId=String(row.eventId),marketKey=consensusKey(row);
    if(!byEvent.has(eventId))byEvent.set(eventId,new Map());
    const byMarket=byEvent.get(eventId);
    if(!byMarket.has(marketKey))byMarket.set(marketKey,[]);
    byMarket.get(marketKey).push(row);
  }
  const decisiveEventIds=new Set();
  for(const[eventId,byMarket]of byEvent.entries()){
    for(const rows of byMarket.values()){
      const required=requiredSelections(rows[0]);
      if(!required)continue;
      const byBook=new Map();
      for(const row of rows){const bookKey=canonicalBookmakerKey(row.bookmaker);if(bookKey==='bet365')continue;if(!byBook.has(bookKey))byBook.set(bookKey,new Set());byBook.get(bookKey).add(canonicalSelection(row.selection));}
      let complete=0;
      for(const selections of byBook.values())if(required.every(selection=>selections.has(selection)))complete+=1;
      if(complete>=MIN_VALID_BOOKMAKERS-1){decisiveEventIds.add(eventId);break;}
    }
  }
  return decisiveEventIds;
}
function eventHasBet365DecisivePotential(accepted,eventId){return buildBet365DecisivePotentialIndex(accepted).has(String(eventId));}
`;
const fnPattern = /function eventHasBet365DecisivePotential\(accepted,eventId\)\{[\s\S]*?\n\}(?=\n\/\/ 2026-08-14 CEO diagnostic directive:)/;
if (!fnPattern.test(s)) throw new Error('eventHasBet365DecisivePotential function boundary not found');
s = s.replace(fnPattern, replacement.trimEnd());

const primaryPattern = /(const uniqueEventCandidates=\[\.\.\.new Map\(uncovered\.map\(item=>\[String\(item\.eventId\),item\]\)\)\.values\(\)\];\n\s*)const decisiveEventCandidates=uniqueEventCandidates\.filter\(item=>eventHasBet365DecisivePotential\(inline\.opportunities,item\.eventId\)\)\.slice\(0,12\);/;
if (!primaryPattern.test(s)) throw new Error('primary decisive candidate block not found');
s = s.replace(primaryPattern, `$1// Compute the exact same decisive-potential predicate once for the whole scan. The old\n  // per-event helper rescanned every normalized row for every fixture, producing an O(N^2)\n  // CPU hot path on large provider feeds and triggering Cloudflare 1102 after network I/O\n  // had already completed. This index changes no gate; it only memoizes the existing truth.\n  const decisivePotentialEventIds=buildBet365DecisivePotentialIndex(inline.opportunities);\n  const decisiveEventCandidates=uniqueEventCandidates.filter(item=>decisivePotentialEventIds.has(String(item.eventId))).slice(0,12);`);

const fallbackPattern = /const impossibleEventIds=new Set\(\[\.\.\.new Set\(stillUncovered\.map\(item=>String\(item\.eventId\)\)\)\]\.filter\(eventId=>!eventHasBet365DecisivePotential\(inline\.opportunities,eventId\)\)\);/;
if (!fallbackPattern.test(s)) throw new Error('fallback impossible-event block not found');
s = s.replace(fallbackPattern, 'const impossibleEventIds=new Set([...new Set(stillUncovered.map(item=>String(item.eventId)))].filter(eventId=>!decisivePotentialEventIds.has(eventId)));');

fs.writeFileSync(path, s);
console.log('v115 decisive-potential O(N) patch applied');
