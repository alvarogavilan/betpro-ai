import assert from 'node:assert/strict';
import test from 'node:test';
import { handleCombinationPickAdmin } from '../../src/operations/combination-pick-admin.js';

class MemoryKV{constructor(entries=[]){this.values=new Map(entries);}async get(key){return this.values.get(key)??null;}async put(key,value){this.values.set(key,value);}}
function request(body,token='secret'){return new Request('https://example.test/api/admin/picks/combinations',{method:'POST',headers:{'content-type':'application/json','x-admin-token':token},body:JSON.stringify(body)});}
function record(recordId,fixtureId,overrides={}){return {recordId,state:'SHADOW_PENDING_HUMAN_REVIEW',odds:2,publication:{fixtureId,homeTeam:`Home ${fixtureId}`,awayTeam:`Away ${fixtureId}`,market:'match_winner',selection:'home',odds:2,bet365Verified:true,committeeApproved:true,live:false,sportsThesis:'Evidence-backed thesis.'},...overrides};}

function kvFor(records){return new MemoryKV(records.map(item=>[`betpro:shadow:picks:${item.recordId}`,JSON.stringify(item)]));}

test('creates a protected two-leg combination and persists it',async()=>{const LIVE_KV=kvFor([record('pick-1','fixture-1'),record('pick-2','fixture-2',{odds:1.8,publication:{fixtureId:'fixture-2',homeTeam:'C',awayTeam:'D',market:'totals',selection:'over_2_5',odds:1.8,bet365Verified:true,committeeApproved:true,live:false,sportsThesis:'Evidence-backed totals thesis.'}})]);const response=await handleCombinationPickAdmin(request({recordIds:['pick-1','pick-2']}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV});assert.equal(response.status,201);const body=await response.json();assert.equal(body.ok,true);assert.equal(body.combination.state,'COMBINATION_PENDING_HUMAN_REVIEW');assert.equal(body.combination.legCount,2);assert.equal(body.combination.combinedOdds,3.6);assert.equal(body.combination.externalEffectsExecuted,false);const stored=JSON.parse(await LIVE_KV.get(`betpro:shadow:combinations:${body.combination.combinationId}`));assert.equal(stored.auditTrail[0].event,'COMBINATION_CREATED');});

test('rejects a leg without Bet365 verification',async()=>{const bad=record('pick-2','fixture-2');bad.publication.bet365Verified=false;const response=await handleCombinationPickAdmin(request({recordIds:['pick-1','pick-2']}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV:kvFor([record('pick-1','fixture-1'),bad])});assert.equal(response.status,409);const body=await response.json();assert.equal(body.error,'COMBINATION_LEG_NOT_ELIGIBLE');assert.equal(body.legs[0].blockers.includes('BET365_VERIFICATION_REQUIRED'),true);});

test('rejects correlated legs from the same fixture',async()=>{const response=await handleCombinationPickAdmin(request({recordIds:['pick-1','pick-2']}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV:kvFor([record('pick-1','fixture-1'),record('pick-2','fixture-1')])});assert.equal(response.status,409);const body=await response.json();assert.equal(body.error,'CORRELATED_FIXTURE_LEGS_NOT_ALLOWED');});

test('enforces a bounded two-to-four leg count',async()=>{const response=await handleCombinationPickAdmin(request({recordIds:['pick-1']}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV:kvFor([record('pick-1','fixture-1')])});assert.equal(response.status,400);const body=await response.json();assert.equal(body.error,'COMBINATION_LEG_COUNT_INVALID');});
