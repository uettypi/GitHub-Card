import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRepo, humanCount, pageCount, readRepo } from '../src/data.mjs';

const repo = {
  id: 1, full_name: 'Example/repo', owner: { avatar_url: 'https://avatars.githubusercontent.com/u/1' },
  description: 'sample', stargazers_count: 15, forks_count: 1, pushed_at: '2026-06-01T00:00:00Z',
  open_issues_count: 9, has_issues: true
};
const headers = { Link: '<https://api.github.com/repositories/1/contributors?page=2>; rel="next", ' +
  '<https://api.github.com/repositories/1/contributors?per_page=1&page=32>; rel="last"' };

test('repository links and slugs must resolve to a public GitHub path', () => {
  for (const name of ['User/repo.js', ' User/repo.js.git ', 'https://github.com/User/repo.js/?a=1#top']) {
    assert.equal(parseRepo(name), 'User/repo.js');
  }
  for (const name of ['', 'https://evil.test/me/repo','a/..','a/.','a//b','x/b%2f..','a/<script>',
    'x/test" onload=alert(1)', 'x/y/z', 'https://github.com.evil.test/x/y']) {
    assert.equal(parseRepo(name), '');
  }
  assert.equal(parseRepo('org/.github'), 'org/.github');
});

test('count format and contributor pagination including empty repositories', () => {
  assert.deepEqual([0,1,999,1000,1950,251800,30_254_815,undefined].map(humanCount),
    ['0','1','999','1k','2k','252k','30m','—']);
  assert.equal(pageCount({body: null, headers: new Headers()}), 0);
  assert.equal(pageCount({body: [{}], headers: new Headers()}), 1);
  assert.equal(pageCount({body: [{}], headers: new Headers(headers)}), 32);
  assert.throws(() => pageCount({body: [{}], headers: new Headers({Link: '<url>; rel="next"'})}));
});

test('reads canonical data, excludes pull requests and reuses slow-changing details', async t => {
  const requests = [];
  let current = repo;
  let incomplete = false;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.credentials, 'omit');
    const {pathname,searchParams} = new URL(url);
    requests.push(pathname);
    if (pathname.endsWith('/languages')) return Response.json({Rust: 42});
    if (pathname.endsWith('/contributors')) return Response.json([{}], { headers });
    if (pathname.endsWith('/pulls')) return incomplete ? new Response('', {status:502}) : Response.json([{}], {headers: {Link: '<https://api.github.com/repos/Example/repo/pulls?page=4>; rel="last"'}});
    if (pathname.startsWith('/search')) {
      assert.equal(searchParams.get('q'), 'repo:Example/repo is:issue is:open');
      return Response.json({ total_count: 5, incomplete_results: incomplete });
    }
    return Response.json(current);
  });
  const data = await readRepo('Old/Name');
  assert.equal(data.name, 'Example/repo');
  assert.equal(data.issues, 5);
  assert.equal(data.contributors, 32);
  assert.equal(data.languages.Rust, 42);
  assert.equal(requests.length, 4);
  current = { ...repo, stargazers_count: 16, open_issues_count: 0 };
  const next = await readRepo(data.name, data);
  assert.equal(requests.length, 5);
  assert.equal(next.stars, 16);
  assert.equal(next.issues, 0);
  assert.equal(next.contributors, 32);
  current = { ...repo, pushed_at: '2026-06-02T00:00:00Z' };
  incomplete = true;
  const partial = await readRepo(data.name, next);
  assert.equal(requests.length, 10);
  assert.equal(partial.issues, 0);
  assert.equal(partial.partial, true);
  await readRepo(data.name, partial);
  assert.equal(requests.length, 13);
  const extra = await readRepo(data.name, data, true, async () => ({ contributors: 22, usedBy: 999 }));
  assert.equal(extra.contributors, 22);
  assert.equal(extra.usedBy, 999);
});

test('failed details keep cached values, missing fields never turn into an invented zero', async t => {
  t.mock.method(globalThis, 'fetch', async url => url.endsWith('/Example/repo')
    ? Response.json(repo) : new Response('', {status: 502}));
  const first = await readRepo(repo.full_name);
  assert.equal(first.issues, undefined);
  assert.equal(first.partial, true);
  const second = await readRepo(repo.full_name, {id:1, contributors: 32, languages:{Rust:30}, issues:7});
  assert.equal(second.issues, 7);
  assert.equal(second.contributors, 32);
  assert.equal(second.languages.Rust, 30);
});

test('observes Retry-After without applying expired cooldowns to future errors', async t => {
  let now = 1700000000000;
  t.mock.method(Date, 'now', () => now);
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    new Response(null, { status: 429, headers: {'Retry-After': '60'} }));
  await assert.rejects(readRepo(repo.full_name), {status:429, until: now + 60_000});
  await assert.rejects(readRepo(repo.full_name), {status:429});
  assert.equal(fetch.mock.callCount(), 1);
  now += 61000;
  fetch.mock.mockImplementation(async () => new Response(null, {status:500}));
  await assert.rejects(readRepo(repo.full_name), {status:500, until:undefined});
});
