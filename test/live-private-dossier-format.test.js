const assert=require('node:assert/strict');
const {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync}=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {spawnSync}=require('node:child_process');
const root=mkdtempSync(join(tmpdir(),'betpro-live-format-'));
const make=(p)=>mkdirSync(join(root,p),{recursive:true});
try{
  make('src/runtime');make('src/operations');make('src/intelligence');
  writeFileSync(join(root,'package.json'),JSON.stringify({type:'module'}));
  writeFileSync(join(root,'src/runtime/live-candidate-private-telegram.js'),readFileSync('src/runtime/live-candidate-private-telegram.js','utf8'));
  writeFileSync(join(root,'src/runtime/live-candidate-preview-page.js'),"export const SNAPSHOT_KEY='snapshot'; export function summarizeLiveCandidateSnapshot(){return{}};\n");
  writeFileSync(join(root,'src/operations/private-review-telegram-sender.js'),"export function privateReviewTelegramCredentialPairs(){return[];}\n");
  writeFileSync(join(root,'src/operations/telegram-message-splitter.js'),"export function splitTelegramMessage(value){return[value];}\n");
  writeFileSync(join(root,'src/runtime/live-candidate-manual-publish.js'),"export const CANDIDATE_TTL_SECONDS=1800; export function manualPublicationBaseEligible(){return true;} export async function buildManualPublishKeyboard(){return{inline_keyboard:[]}} export function manualCandidateId(){return'id'} export function manualCandidateKey(){return'key'} export async function revalidateFreshBet365(){return{ok:false,reason:'TEST_STUB_NOT_USED_BY_FORMAT_ONLY_TEST'}};\n");
  writeFileSync(join(root,'src/runtime/live-candidate-ceo-console.js'),"export async function buildCeoLiveConsoleContext(){return{}};\nexport function rawLiveEventForCandidate(snapshot,baseData){return baseData||{};}\n");
  writeFileSync(join(root,'src/runtime/live-candidate-pre-send-revalidation.js'),"export async function revalidateLiveFixtureBeforeTelegram(){return{aligned:true}};\n");
  writeFileSync(join(root,'src/intelligence/live-historical-context.js'),"export async function getLiveHistoricalContext(){return null;}\n");
  writeFileSync(join(root,'src/intelligence/live-history-probability-calibrator.js'),"export default {calibrateRadarWithHistoricalContext(){return{verifiedMarkets:[]}}};\n");
  const runner=`
import assert from 'node:assert/strict';
import {buildPrivateLiveNearMissMessage} from './src/runtime/live-candidate-private-telegram.js';
const data={homeTeam:'Hammarby TFF',awayTeam:'Karlbergs BK',competition:'1ª División - Norte',minute:13,scoreline:'0-0',market:'first_half_total_goals_live',selection:'over',line:.5,modelProbability:.78,impliedProbability:.735,edge:.045,expectedValue:.061,fairOdds:1.28,bet365:{price:1.36,ageSeconds:3},stats:{home:{xg:.55,totalShots:5,shotsOnTarget:2,corners:2},away:{xg:.12,totalShots:2,shotsOnTarget:0,corners:0}},historicalEvidence:{firstHalf:{home:{recent10:{matches:10,over05Pct:80,over15Pct:40,scoredPct:70}},away:{recent10:{matches:10,over05Pct:70,over15Pct:30,scoredPct:50}}},headToHead:{matches:4}},fixtureDetails:{country:'Suecia'}};
const message=buildPrivateLiveNearMissMessage(data,true);
assert.match(message,/1 solo gol más/);assert.match(message,/tiros 7 · a puerta 2 · xG 0.67/);assert.match(message,/HISTÓRICO PROFUNDO/);assert.match(message,/≥1 gol en 1ª parte · 10p 8\\/10 \\(80%\\)/);assert.match(message,/TU DECISIÓN/);assert.doesNotMatch(message,/xg:home|shotsOnTarget:home|<b>RIESGO<\\/b>/);assert.ok(message.length<2500);console.log('ok - compact human-readable CEO dossier');
`;
  writeFileSync(join(root,'runner.mjs'),runner);
  // Plain node, not `node --test`: this file already runs under `--test`, and
  // Node >=22.x treats a nested --test invocation as recursive and silently
  // skips it. runner.mjs has no node:test test() blocks -- it's a plain
  // assert-driven script -- so this is equivalent without the recursion guard.
  const result=spawnSync(process.execPath,[join(root,'runner.mjs')],{encoding:'utf8',maxBuffer:5*1024*1024});
  assert.equal(result.status,0,`${result.stdout}\n${result.stderr}`);assert.match(result.stdout,/compact human-readable CEO dossier/);console.log('ok');
}finally{rmSync(root,{recursive:true,force:true});}
