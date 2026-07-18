const test = require('node:test');
const assert = require('node:assert/strict');
const {
  canonicalTeam,
  compatibleTeam,
  teamSearchTerms,
  matchingFixture
} = require('../src/intelligence/intelligence-evidence-join');

test('canonicalizes current and historical Chinese club names conservatively', () => {
  assert.equal(canonicalTeam('Chongqing Tonglianglong FC'), 'chongqing tongliang long');
  assert.equal(canonicalTeam('Chongqing Tongliang Long'), 'chongqing tongliang long');
  assert.equal(canonicalTeam('Dalian Zhixing'), 'dalian yingbo');
  assert.equal(canonicalTeam('Dalian Yingbo FC'), 'dalian yingbo');
  assert.equal(canonicalTeam('Shandong Luneng Taishan FC'), 'shandong taishan');
  assert.equal(canonicalTeam('Shandong Taishan FC'), 'shandong taishan');
  assert.equal(canonicalTeam('Zhejiang FC'), 'zhejiang professional');
});

test('provides bounded verified search terms for Chinese fixtures', () => {
  assert.ok(teamSearchTerms('Chongqing Tonglianglong FC').some(term => canonicalTeam(term) === 'chongqing tongliang long'));
  assert.ok(teamSearchTerms('Dalian Yingbo').includes('Dalian Zhixing'));
  assert.ok(teamSearchTerms('Shandong Luneng Taishan FC').some(term => canonicalTeam(term) === 'shandong taishan'));
  assert.ok(teamSearchTerms('Zhejiang').includes('Zhejiang FC'));
  assert.ok(teamSearchTerms('Dalian Yingbo').length <= 4);
});

test('matches API-Football style Chinese names without reversing fixture orientation', () => {
  const rows = [{
    fixture: { id: 7788, date: '2026-07-18T11:35:00.000Z' },
    teams: {
      home: { id: 101, name: 'Dalian Zhixing' },
      away: { id: 202, name: 'Shandong Taishan' }
    }
  }];
  assert.equal(matchingFixture(rows, {
    homeTeam: 'Dalian Yingbo',
    awayTeam: 'Shandong Luneng Taishan FC',
    kickoff: '2026-07-18T11:35:00.000Z'
  })?.fixture?.id, 7788);
  assert.equal(matchingFixture(rows, {
    homeTeam: 'Shandong Luneng Taishan FC',
    awayTeam: 'Dalian Yingbo',
    kickoff: '2026-07-18T11:35:00.000Z'
  }), null);
  assert.equal(compatibleTeam('Chongqing Tonglianglong FC', 'Chongqing Tongliang Long'), true);
});
