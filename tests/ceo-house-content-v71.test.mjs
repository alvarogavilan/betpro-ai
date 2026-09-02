import assert from 'node:assert/strict';
import { handleCeoReadingDataAdmin } from '../src/operations/ceo-reading-data-admin.js';
import { ceoHouseServerResponse } from '../src/runtime/ceo-house-server.js';

const env={BETPRO_ADMIN_TOKEN:'secret',LIVE_KV:{async get(){return null;},async list(){return {keys:[]};}}};
const auth={'x-admin-token':'secret'};

const bible=await handleCeoReadingDataAdmin(new Request('https://x/api/admin/bible/sections',{headers:auth}),env);
const bibleBody=await bible.json();
assert.equal(bibleBody.ok,true);
assert.ok(bibleBody.sections.length>=8);
assert.equal(bibleBody.source,'versioned_builtin_fallback');

const library=await handleCeoReadingDataAdmin(new Request('https://x/api/admin/library/shelves',{headers:auth}),env);
const libraryBody=await library.json();
assert.equal(libraryBody.ok,true);
assert.ok(libraryBody.total>=10);
assert.equal(libraryBody.source,'versioned_builtin_fallback');

// v72 (commit 2b21b27c, "Replace stacked sections with native independent tabs") gated all
// content behind the admin token: an unauthenticated GET now renders only the login form and the
// public audit link, never Bible/library/picks content.
const get=await ceoHouseServerResponse(new Request('https://x/live/ceo-centre'),env);
const html=await get.text();
assert.match(html,/method="post"/);
assert.doesNotMatch(html,/<script/i);
assert.match(html,/Introduce el token/);

const form=new FormData();
form.set('token','secret');
const authed=await ceoHouseServerResponse(new Request('https://x/live/ceo-centre',{method:'POST',body:form}),env);
const authedHtml=await authed.text();
assert.match(authedHtml,/🧾 Picks/);
assert.match(authedHtml,/📖 Biblia/);
assert.doesNotMatch(authedHtml,/<script/i);
