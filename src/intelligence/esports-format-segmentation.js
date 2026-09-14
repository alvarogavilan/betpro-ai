const text=v=>String(v??'').trim();
const lower=v=>text(v).toLowerCase();
const QUICK_PATTERNS=[/\b8\s*min(?:ute)?s?\b/i,/\b10\s*min(?:ute)?s?\b/i,/\b12\s*min(?:ute)?s?\b/i,/\b2\s*x\s*4\s*min\b/i,/\b2\s*x\s*5\s*min\b/i,/\b2\s*x\s*6\s*min\b/i,/\bgt\s*league\b/i,/\bbattle.*football\b/i];
function descriptor(event={}){return text(`${event.competition||event?.league?.name||''} ${event.homeTeam||event.home||''} ${event.awayTeam||event.away||''}`);}
// 2026-09-14 (real CEO report: "ni esport ni tenis de mesa he visto un solo pick"): "Battle
// football" is the actual branded title odds-api.io/Bet365 use for the EA FC/eFootball quick
// battle-mode market -- QUICK_PATTERNS above already recognized it (`\bbattle.*football\b`), but
// footballLike required efootball/esoccer/"ea fc"/fifa in the title and never matched "battle
// football" itself. So every real event titled that way fell through to 'UNKNOWN', and
// esportsEvidence() (rapid-sports-derived-market-evidence.js) hard-rejects 'UNKNOWN' format with
// zero evidence -- silently blocking what is likely the single most common esports title from
// ever qualifying for a pick.
function classifyVerifiedEsportsFormat(event={}){const raw=descriptor(event),s=lower(raw);if(/counter|cs2|cs:go/.test(s))return'CS2';if(/league of legends|\blol\b/.test(s))return'LOL';if(/dota/.test(s))return'DOTA';if(/valorant/.test(s))return'VALORANT';const footballLike=/efootball|e-soccer|esoccer|ea\s*fc|fifa|battle.*football/.test(s);const explicitQuick=QUICK_PATTERNS.some(r=>r.test(raw));if(footballLike&&explicitQuick)return'EA_FC_QUICK';return'UNKNOWN';}
function esportsCompetitionKey(event={}){return text(event.competition||event?.league?.name||'UNKNOWN');}
export{descriptor,classifyVerifiedEsportsFormat,esportsCompetitionKey};
export default{classifyVerifiedEsportsFormat,esportsCompetitionKey};
