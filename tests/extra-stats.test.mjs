import assert from 'node:assert/strict';
import test from 'node:test';
import { extraStats } from '../tools/extra-stats.mjs';

test('uses the public sidebar once, without credentials or redirects', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({
    usedBy: { dependentCount: 123456, dependents: [] },
    contributors: { contributorCount: 370, contributors: [] }
  }));
  assert.deepEqual(await extraStats('demo-user/hello.world'), { usedBy: 123456, contributors: 370 });
  assert.equal(request.mock.callCount(), 1);
  const [url, options] = request.mock.calls[0].arguments;
  assert.equal(url, 'https://github.com/demo-user/hello.world/_sidebar');
  assert.equal(options.redirect, 'error');
  assert.equal(options.credentials, 'omit');
  assert.ok(options.signal instanceof AbortSignal);
});

test('rejects non-canonical repository paths before making a request', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  for (const invalid of [null, '', 'a/..', 'a/%2e%2e', 'a/b?x', 'a/b#x', 'a/b/c',
    '//example.com/a/b', 'https://github.com/a/b', 'a/b\\..', 'a/b\n', 'a/b/']) {
    assert.deepEqual(await extraStats(invalid), {});
  }
  assert.equal(request.mock.callCount(), 0);
});

test('omits unavailable counts and keeps explicit zeroes', async t => {
  let body;
  t.mock.method(globalThis, 'fetch', async () => Response.json(body));
  body = { usedBy: null, contributors: { contributorCount: 1 } };
  assert.deepEqual(await extraStats('a/b'), { contributors: 1 });
  body = { usedBy: { dependentCount: 0 }, contributors: { contributorCount: -4 } };
  assert.deepEqual(await extraStats('a/b'), { usedBy: 0 });
  body = { usedBy: { dependentCount: '2k' }, contributors: { contributorCount: 1.5 } };
  assert.deepEqual(await extraStats('a/b'), {});
});

test('network failures, rate limits and invalid data leave REST values intact', async t => {
  const responses = [
    () => { throw new Error('timeout'); },
    () => Response.json({ usedBy: { dependentCount: 0 } }, { status: 429 }),
    () => new Response('<html>Unavailable</html>', { headers: { 'Content-Type': 'text/html' } }),
    () => new Response('{', { headers: { 'Content-Type': 'application/json' } })
  ];
  let reply;
  t.mock.method(globalThis, 'fetch', async () => reply());
  for (reply of responses) assert.deepEqual(await extraStats('a/b'), {});
});
