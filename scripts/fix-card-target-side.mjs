import fs from 'node:fs';
const path='src/operations/automatic-shadow-settlement.js';
let source=fs.readFileSync(path,'utf8');
const old="function cardTargetSide(record={}){const team=normalizedTeam(record?.marketEvidence?.team||record?.proposal?.marketEvidence?.team||record?.sportingEvidence?.market?.team||record?.publication?.team||record?.team),home=normalizedTeam(record?.publication?.homeTeam||record?.homeTeam),away=normalizedTeam(record?.publication?.awayTeam||record?.awayTeam);if(team&&team===home)return'home';if(team&&team===away)return'away';return null;}";
const replacement="function cardTargetSide(record={}){const team=normalizedTeam(record?.marketEvidence?.team||record?.proposal?.marketEvidence?.team||record?.publication?.evidence?.market?.team||record?.evidence?.market?.team||record?.sportingEvidence?.market?.team||record?.publication?.team||record?.team),home=normalizedTeam(record?.publication?.homeTeam||record?.homeTeam),away=normalizedTeam(record?.publication?.awayTeam||record?.awayTeam);if(team&&team===home)return'home';if(team&&team===away)return'away';return null;}";
if(source.includes(replacement)){console.log('already fixed');process.exit(0);}
if(!source.includes(old))throw new Error('cardTargetSide anchor not found');
source=source.replace(old,replacement);
fs.writeFileSync(path,source);
const testPath='test/automatic-shadow-card-settlement.test.mjs';
let test=fs.readFileSync(testPath,'utf8');
if(!test.includes('publication evidence market team'))test += `\ntest('team card target reads canonical Shadow publication evidence market team',()=>{const record={market:'team_cards',selection:'under',line:2.5,publication:{homeTeam:'Botafogo',awayTeam:'Palmeiras',evidence:{market:{team:'Botafogo'}}}};const result=resolveOfficialCardOutcome(record,{ok:true,counts:{home:2,away:4,total:6},source:'test'},{home:0,away:1});assert.equal(result.ok,true);assert.equal(result.outcome,'WON');});\n`;
fs.writeFileSync(testPath,test);
