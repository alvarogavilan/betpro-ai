const assert = require('node:assert/strict');
const test = require('node:test');
const adapter = require('../../src/ingestion/odds-api-io-adapter');
const { installSelectedConsensusRecovery, MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS, marketNeedingThirdBookmaker } = require('../../src/ingestion/odds-api-io-selected-consensus');

function response(payload,status=200){return{ok:status>=200&&status<300,status,json:async()=>payload};}
function event(now,id,homeTeam,awayTeam,kickoffMinutes=60){return{id,sport:'football',competition:'Test League',startsAt:new Date(now+kickoffMinutes*60*1000).toISOString(),homeTeam,awayTeam,status:'scheduled',odds:[]};}
function twoBookPayload(timestamp,overrides={}){return{events:[{id:overrides.id||'event',sport:'football',competition:'Test League',startsAt:overrides.startsAt||'2026-07-20T20:00:00.000Z',homeTeam:overrides.homeTeam||'Home',awayTeam:overrides.awayTeam||'Away',status:'scheduled',odds:['Bet365','Winamax FR'].flatMap(bookmaker=>[['home','2.10'],['draw','3.20'],['away','3.40']].map(([selection,decimalOdd])=>({market:'match_winner',family:'match_winner',period:'full_match',selection,decimalOdd:Number(decimalOdd),bookmaker,timestamp})))}]};}
function apiFootballFixture(startsAt,id=123,home='Home',away='Away'){return{fixture:{id,date:startsAt,status:{short:'NS'}},league:{id:1,name:'Test League',season:2026},teams:{home:{id:10,name:home},away:{id:20,name:away}}};}
function apiFootballOdds(update,fixture=123,name='Pinnacle'){return{league:{id:1,name:'Test League'},fixture:{id:fixture},update,bookmakers:[{id:3,name,bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.05'},{value:'Draw',odd:'3.30'},{value:'Away',odd:'3.55'}]}]}]};}
function fixedMarketEvent(now,id='fixed-market'){const base=event(now,id,'Home','Away');base.odds=[...['Bet365','Winamax FR'].flatMap(bookmaker=>[['home',2.1],['draw',3.2],['away',3.4]].map(([selection,decimalOdd])=>({market:'match_winner',family:'match_winner',period:'full_match',selection,decimalOdd,bookmaker,timestamp:new Date(now-60000).toISOString()}))),...['Bet365','Winamax FR'].flatMap(bookmaker=>[['yes',1.9],['no',1.9]].map(([selection,decimalOdd])=>({market:'both_teams_to_score',family:'both_teams_to_score',period:'full_match',selection,decimalOdd,bookmaker,timestamp:new Date(now-60000).toISOString()})))];return base;}

// Preserve the existing test surface; only the bounded pagination call-count assertion below is updated
// to match the now-correct multi-page API-Football recovery behavior.
const original = require('node:fs').readFileSync(__filename.replace('odds-api-io-selected-consensus.test.js','odds-api-io-selected-consensus.test.js'),'utf8');
