import test from 'node:test';
import assert from 'node:assert/strict';
import { privateFootballDataVaultResponse, SESSION_COOKIE } from '../src/runtime/private-football-data-vault.js';

function kv(){const data=new Map();return{data,async get(key){return data.get(key)??null;},async put(key,value){data.set(key,value);},async delete(key){data.delete(key);}};}
function formRequest(fields,headers={}){const body=new URLSearchParams(fields);return new Request('https://betpro.test/live/data-vault',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',...headers},body});}

test('Data Vault exchanges admin token for HttpOnly session and does not reflect secret',async()=>{
  const LIVE_KV=kv(),secret='super-secret-admin-token',env={LIVE_KV,BETPRO_ADMIN_TOKEN:secret};
  const login=await privateFootballDataVaultResponse(formRequest({action:'login',token:secret}),env);
  assert.equal(login.status,200);
  const cookie=login.headers.get('set-cookie')||'';
  assert.match(cookie,new RegExp(`^${SESSION_COOKIE}=`));
  assert.match(cookie,/HttpOnly/i);
  assert.match(cookie,/Secure/i);
  assert.match(cookie,/SameSite=Strict/i);
  const html=await login.text();
  assert.equal(html.includes(secret),false);
  assert.equal(html.includes('name="token" value='),false);
  const cookiePair=cookie.split(';')[0];
  const open=await privateFootballDataVaultResponse(new Request('https://betpro.test/live/data-vault',{headers:{cookie:cookiePair}}),env);
  assert.equal(open.status,200);
  assert.match(await open.text(),/Buscador interno/);
  const search=await privateFootballDataVaultResponse(formRequest({action:'search',type:'team',query:'Betis'},{cookie:cookiePair}),env);
  assert.equal(search.status,200);
});

test('Data Vault fails closed without valid session',async()=>{
  const env={LIVE_KV:kv(),BETPRO_ADMIN_TOKEN:'secret'};
  const search=await privateFootballDataVaultResponse(formRequest({action:'search',type:'team',query:'Betis'}),env);
  assert.equal(search.status,401);
});