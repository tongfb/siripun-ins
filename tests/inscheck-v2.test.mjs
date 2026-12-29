import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalInsCode,
  estimateNeuronsFromUsage,
  parseAiExtractionResponse,
  parseInsTokens,
  sanitizeNotFoundTerm,
  thaiDateParts
} from '../src/lib/ins-engine.js';
import worker from '../src/worker.js';

test('canonicalInsCode handles INS, E-numbers, and roman suffixes', () => {
  assert.equal(canonicalInsCode('INS 100 (I)'), '100(i)');
  assert.equal(canonicalInsCode('E621'), '621');
  assert.equal(canonicalInsCode('e150D'), '150d');
  assert.equal(canonicalInsCode('322(ii)'), '322(ii)');
});

test('parseInsTokens parses multi-format tokens without duplicates', () => {
  assert.deepEqual(
    parseInsTokens('INS 300, E621, 100 (i), 100(i), 150d'),
    ['300', '621', '100(i)', '150d']
  );
});

test('parseInsTokens ignores ingredient weights and trailing E words (Siangpure regression)', () => {
  const herbalLabel = 'IN 100 g CONTAINS ACTIVE INGREDIENTS LICORICE 15.00 g MANDARIN ORANGE 6.40 g CRAB EYE VINE 3.85 g G 119/68 30 เม็ด';
  assert.deepEqual(parseInsTokens(herbalLabel), []);
});

test('sanitizeNotFoundTerm blocks PII while keeping Thai/EN additive terms', () => {
  assert.equal(sanitizeNotFoundTerm('ผงชูรส'), 'ผงชูรส');
  assert.equal(sanitizeNotFoundTerm('Sodium Benzoate'), 'sodium benzoate');
  assert.equal(sanitizeNotFoundTerm('081-234-5678'), null);
  assert.equal(sanitizeNotFoundTerm('test@example.com'), null);
  assert.equal(sanitizeNotFoundTerm('https://example.com'), null);
  assert.equal(sanitizeNotFoundTerm('1234567890123'), null);
  assert.equal(sanitizeNotFoundTerm('a'.repeat(45)), null);
});

test('thaiDateParts computes UTC+7 accurately', () => {
  // 2026-12-29T20:30:00Z = 2026-12-30 03:30 Asia/Bangkok (Wednesday = 3)
  const parts = thaiDateParts(Date.UTC(2026, 11, 29, 20, 30, 0));
  assert.equal(parts.dayUtc, '2026-12-29');
  assert.equal(parts.dayTh, '2026-12-30');
  assert.equal(parts.hourTh, 3);
  assert.equal(parts.dowTh, 3);
  assert.equal(parts.nextResetUtc, '2026-12-30T00:00:00.000Z');
});

test('estimateNeuronsFromUsage computes gemma-4-26b-a4b-it cost accurately', () => {
  const n = estimateNeuronsFromUsage('@cf/google/gemma-4-26b-a4b-it', {
    prompt_tokens: 1500,
    completion_tokens: 150
  });
  // 1500/1e6 * 9091 (13.64) + 150/1e6 * 27273 (4.09) = 17.73 -> ceil = 18
  assert.equal(n, 18);
});

test('parseAiExtractionResponse parses strict JSON and preserves readable_no_ins', () => {
  const res1 = parseAiExtractionResponse({
    response: '```json\n{"scan_status":"found_ins","items":[{"ins_code":"INS 330","raw_text":"INS 330","confidence":"high"},{"additive_name":"โซเดียมเบนโซเอต","raw_text":"โซเดียมเบนโซเอต","confidence":"low"}]}\n```'
  });
  assert.equal(res1.scan_status, 'found_ins');
  assert.equal(res1.items.length, 2);
  assert.equal(res1.items[0].ins_code, '330');
  assert.equal(res1.items[1].additive_name, 'โซเดียมเบนโซเอต');
  assert.equal(res1.items[1].confidence, 'low');

  const res2 = parseAiExtractionResponse({
    response: '{"scan_status":"readable_no_ins","items":[]}'
  });
  assert.equal(res2.scan_status, 'readable_no_ins');
  assert.equal(res2.items.length, 0);

  // Compact schema with 19 additives + parent-child dedup (160a dropped in favor of 160a(i))
  const res3 = parseAiExtractionResponse({
    response: '{"s":"found_ins","codes":["202","211","282","150d","160a","160a(i)","102","110","124","322(i)","330","414","420(ii)","466","470(i)","471","475","477","903","925","1520"],"names":[],"low":["414"]}'
  });
  assert.equal(res3.scan_status, 'found_ins');
  assert.equal(res3.items.length, 20);
  assert.equal(res3.items.some((x) => x.ins_code === '160a'), false);
  assert.equal(res3.items.find((x) => x.ins_code === '414')?.confidence, 'low');
});

test('Worker redirects /inscheck -> /inscheck/ preserving query and sets camera-allowed headers', async () => {
  const env = { ENVIRONMENT: 'staging', ALLOW_INDEXING: 'false', CANONICAL_ORIGIN: 'https://siripun.com' };
  const ctx = { waitUntil: () => {} };

  const redir = await worker.fetch(new Request('https://siripun-ins-staging.tongfb.workers.dev/inscheck?q=300,330'), env, ctx);
  assert.equal(redir.status, 301);
  assert.equal(redir.headers.get('location'), 'https://siripun-ins-staging.tongfb.workers.dev/inscheck/?q=300,330');

  const page = await worker.fetch(new Request('https://siripun-ins-staging.tongfb.workers.dev/inscheck/'), env, ctx);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('permissions-policy') || '', /camera=\(self\)/);
  const html = await page.text();
  assert.match(html, /noindex, nofollow/);
  assert.match(html, /canonical" href="https:\/\/siripun\.com\/inscheck\/"/);
});

test('Worker AI endpoint rejects missing Turnstile token (Fail-Closed)', async () => {
  const env = { ENVIRONMENT: 'staging', TURNSTILE_SECRET_KEY: 'dummy-secret' };
  const ctx = { waitUntil: () => {} };
  const req = new Request('https://siripun-ins-staging.tongfb.workers.dev/inscheck/api/ai-extract', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mime_type: 'image/jpeg', image_base64: 'AAAA' })
  });
  const res = await worker.fetch(req, env, ctx);
  assert.equal(res.status, 403);
  const data = await res.json();
  assert.equal(data.error, 'turnstile-required');
});
