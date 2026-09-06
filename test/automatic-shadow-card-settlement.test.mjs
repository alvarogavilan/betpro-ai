import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveOfficialScoreOutcome,resolveOfficialCardOutcome} from '../src/operations/automatic-shadow-settlement.js';

test('card under never settles from goal score',()=>{const record={market:'team_cards',selection:'under',line:2.5,publication:{homeTeam:'Botafogo',awayTeam:'Palmeiras'}};const result=resolveOfficialScoreOutcome(record,0,0);assert.equal(result.ok,false);assert.equal(result.blocker,'CARD_MARKET_REQUIRES_OFFICIAL_CARD_EVIDENCE');});

test('team cards under uses official card count',()=>{const record={market:'team_cards',selection:'under',line:2.5,publication:{homeTeam:'Botafogo',awayTeam:'Palmeiras'},marketEvidence:{team:'Botafogo'}};const result=resolveOfficialCardOutcome(record,{ok:true,counts:{home:2,away:3,total:5},source:'test'},{home:1,away:0});assert.equal(result.ok,true);assert.equal(result.outcome,'WON');assert.equal(result.cardCounts.home,2);});

test('team cards under loses at three cards',()=>{const record={market:'team_cards',selection:'under',line:2.5,publication:{homeTeam:'Botafogo',awayTeam:'Palmeiras'},marketEvidence:{team:'Botafogo'}};const result=resolveOfficialCardOutcome(record,{ok:true,counts:{home:3,away:1,total:4},source:'test'},{home:0,away:0});assert.equal(result.outcome,'LOST');});

test('total cards over uses card total not goals',()=>{const record={market:'total_cards',selection:'over',line:4.5,publication:{homeTeam:'Espanyol',awayTeam:'Sevilla'}};const result=resolveOfficialCardOutcome(record,{ok:true,counts:{home:3,away:2,total:5},source:'test'},{home:0,away:0});assert.equal(result.outcome,'WON');});

test('team card target reads canonical Shadow publication evidence market team',()=>{const record={market:'team_cards',selection:'under',line:2.5,publication:{homeTeam:'Botafogo',awayTeam:'Palmeiras',evidence:{market:{team:'Botafogo'}}}};const result=resolveOfficialCardOutcome(record,{ok:true,counts:{home:2,away:4,total:6},source:'test'},{home:0,away:1});assert.equal(result.ok,true);assert.equal(result.outcome,'WON');});
