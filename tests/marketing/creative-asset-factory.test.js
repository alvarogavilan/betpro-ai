import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCreativeAssetPack } from '../../src/marketing/creative-asset-factory.js';

const valid = {
  topic: 'Cómo analiza BetPro AI un partido',
  hook: 'La mayoría de las oportunidades no deberían convertirse en apuesta.',
  proof: 'BetPro AI cruza datos deportivos, histórico, mercado, contexto y un comité con vetos reales antes de preparar cualquier candidato.',
  cta: 'Sigue el proyecto y entra al canal gratuito.'
};

test('creates a complete manual-review creative pack', () => {
  const result = buildCreativeAssetPack(valid);
  assert.equal(result.ok, true);
  assert.equal(result.state, 'CREATIVE_PACK_READY_FOR_HUMAN_REVIEW');
  assert.equal(result.assets.xPosts.length, 3);
  assert.equal(result.assets.xPosts.every((post) => post.content.length <= 280), true);
  assert.equal(result.assets.shortVideo.durationSeconds, 20);
  assert.equal(result.assets.stickers.length >= 5, true);
  assert.equal(result.safety.canPublish, false);
  assert.equal(result.safety.humanReviewRequired, true);
});

test('blocks weak or incomplete creative briefs', () => {
  const result = buildCreativeAssetPack({ topic: 'Fútbol', hook: 'Hola', proof: 'Poco texto' });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('STRONG_HOOK_REQUIRED'));
  assert.ok(result.blockers.includes('EVIDENCE_OR_VALUE_PROPOSITION_REQUIRED'));
});

test('blocks any publishing request', () => {
  const result = buildCreativeAssetPack({ ...valid, xPublish: true });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('PUBLISHING_DISABLED'));
});
