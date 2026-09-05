import test from 'node:test';
import assert from 'node:assert/strict';
import { hashtagsForContent } from '../../src/marketing/x-marketing-os.js';

test('default hashtag behavior is unchanged: exactly the primary topical tag plus the brand tag', () => {
  assert.deepEqual(hashtagsForContent('Análisis LIVE minuto 32'), ['#FutbolEnDirecto', '#BetProAI']);
  assert.deepEqual(hashtagsForContent('Cuota Bet365 y Value'), ['#ApuestasDeportivas', '#BetProAI']);
  assert.deepEqual(hashtagsForContent('contenido genérico sin palabras clave'), ['#AnalisisDeportivo', '#BetProAI']);
});

test('extraVariety adds a real, keyword-driven third tag when content matches a secondary bucket', () => {
  const tags = hashtagsForContent('Pronóstico y previa del partido de mañana', { extraVariety: true });
  assert.equal(tags.length, 3);
  assert.equal(tags[0], '#AnalisisDeportivo');
  assert.equal(tags[2], '#BetProAI');
  assert.equal(tags[1], '#PronosticosFutbol');
});

test('extraVariety never exceeds the caller-supplied character budget', () => {
  const tags = hashtagsForContent('Pronóstico y previa del partido de mañana', { extraVariety: true, remainingChars: 10 });
  assert.deepEqual(tags, ['#AnalisisDeportivo', '#BetProAI']);
});

test('extraVariety is a no-op without a matching secondary bucket', () => {
  const tags = hashtagsForContent('Cuota Bet365 y precio justo', { extraVariety: true });
  assert.deepEqual(tags, ['#ApuestasDeportivas', '#BetProAI']);
});

test('extraVariety adds a distinct tag for value-focused content without duplicating the primary bucket', () => {
  const tags = hashtagsForContent('Cuota Bet365 y Value', { extraVariety: true });
  assert.deepEqual(tags, ['#ApuestasDeportivas', '#ValueBetting', '#BetProAI']);
});
