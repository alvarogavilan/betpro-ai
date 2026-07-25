import assert from 'node:assert/strict';
import test from 'node:test';
import { ceoKnowledgePicksConsoleResponse } from '../../src/runtime/ceo-knowledge-picks-console.js';
import { ceoKnowledgePicksClientResponse } from '../../src/runtime/ceo-knowledge-picks-client.js';

test('CEO house loads versioned standalone client',async()=>{
  const html=await ceoKnowledgePicksConsoleResponse().text();
  assert.match(html,/\/assets\/ceo-house\.js\?v=69/);
  assert.doesNotMatch(html,/<script>\s*\(function/);
});

test('standalone client binds the primary controls',async()=>{
  const js=await ceoKnowledgePicksClientResponse().text();
  assert.match(js,/addEventListener\('click',openHouse\)/);
  assert.match(js,/JavaScript conectado/);
  assert.match(js,/Promise\.all\(\[loadBible\(\),loadLibrary\(\),loadStats\(\),loadPicks\(\)\]\)/);
});
