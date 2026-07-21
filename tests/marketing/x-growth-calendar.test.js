import test from 'node:test';
import assert from 'node:assert/strict';
import { PROHIBITED_CLAIMS } from '../../src/marketing/x-controlled-publisher.js';
import {
  AUTO_SLOTS,
  ENGAGEMENT_ENDINGS,
  GROWTH_CALENDAR,
  RECENT_DUPLICATE_WINDOW_MS,
  automaticTemplateFor,
  contentDuplicate,
  growthCycleIndex,
  madridDayIndex,
} from '../../src/marketing/x-marketing-os.js';

const SLOTS=[9,13,18,21];

function dateAtNoon(startMs,days){return new Date(startMs+days*24*60*60*1000).toISOString();}

test('growth calendar defines four evidence-backed windows for every Madrid weekday',()=>{
  assert.equal(Object.keys(GROWTH_CALENDAR).length,7);
  for(let day=0;day<7;day+=1){
    assert.deepEqual(Object.keys(GROWTH_CALENDAR[day]).map(Number).sort((a,b)=>a-b),SLOTS);
    for(const slot of SLOTS){
      const row=GROWTH_CALENDAR[day][slot];
      assert.ok(row.content.length>=80);
      assert.match(row.evidenceReference,/^betpro-bible:/);
      assert.doesNotMatch(row.content,PROHIBITED_CLAIMS);
    }
  }
});

test('four-week Madrid rotation yields 112 unique compliant posts before repeating',()=>{
  const start=Date.parse('2026-07-20T12:00:00.000Z');
  const contents=[];
  for(let day=0;day<28;day+=1){
    const value=dateAtNoon(start,day);
    for(const slot of SLOTS){
      const template=automaticTemplateFor(value,slot,{});
      assert.ok(template);
      assert.ok(template.content.length<=280,`${template.date} ${slot} exceeds X limit`);
      assert.doesNotMatch(template.content,PROHIBITED_CLAIMS);
      assert.match(template.content,/#BetProAI|#FutbolEnDirecto/);
      contents.push(template.content);
    }
  }
  assert.equal(contents.length,112);
  assert.equal(new Set(contents).size,112);
});

test('Monday morning keeps the proven value-education opening',()=>{
  const template=automaticTemplateFor('2026-07-20T07:05:00.000Z',9,{});
  assert.equal(template.day,1);
  assert.match(template.content,/Una cuota baja no garantiza un acierto/);
  assert.equal(template.evidenceReference,'betpro-bible:market-value-discipline:v1');
});

test('Madrid day and four-week cycle are deterministic across UTC boundaries',()=>{
  assert.equal(madridDayIndex('2026-07-20'),1);
  assert.equal(madridDayIndex('2026-07-26'),0);
  const first=growthCycleIndex('2026-07-20');
  assert.equal(growthCycleIndex('2026-07-27'),(first+1)%ENGAGEMENT_ENDINGS.length);
  assert.equal(growthCycleIndex('2026-08-17'),first);
});

test('configured Telegram CTA is appended and character limit remains enforceable',()=>{
  const template=automaticTemplateFor('2026-07-20T07:05:00.000Z',9,{BETPRO_FREE_TELEGRAM_URL:'https://t.me/betpro_free'});
  assert.match(template.content,/Canal gratis: https:\/\/t\.me\/betpro_free/);
  assert.ok(template.content.length<=280);
});

test('duplicate protection covers recent content but permits the next 28-day editorial cycle',()=>{
  const now=Date.parse('2026-08-17T09:00:00.000Z');
  const input={kind:'INSIGHT',content:'Contenido editorial repetible'};
  const recent=[{kind:'INSIGHT',content:input.content,state:'PUBLISHED',publishedAt:new Date(now-20*24*60*60*1000).toISOString()}];
  const old=[{kind:'INSIGHT',content:input.content,state:'PUBLISHED',publishedAt:new Date(now-22*24*60*60*1000).toISOString()}];
  assert.equal(contentDuplicate(recent,input,now),true);
  assert.equal(contentDuplicate(old,input,now),false);
  assert.equal(RECENT_DUPLICATE_WINDOW_MS,21*24*60*60*1000);
});
