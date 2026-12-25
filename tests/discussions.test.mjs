import assert from 'node:assert/strict';
import test from 'node:test';
import { discussionCount } from '../tools/discussions.mjs';

const repo = 'demo/project';
const path = '/' + repo + '/discussions';

function list(rows, page = 1, pages = 1) {
  const featured = `<a class="discussion-title" href="${path}/1">Featured</a>`;
  const items = Array.from({ length: rows }, (_, i) => {
    const href = path + '/' + ((page - 1) * 25 + i + 1);
    return `<a data-hovercard-type="discussion" href="${href}" class="markdown-title js-navigation-open">Title</a>
      <a href="${href}" class="Link--muted">Comments</a>`;
  }).join('');
  const pagination = pages === 1 ? '' : `<a aria-current="page" data-total-pages="${pages}" href="${path}?discussions_q=&amp;page=${page}">${page}</a>
    <a href="${path}?discussions_q=&amp;page=${pages}">${pages}</a>`;
  return `<main><input name="discussions_q" value="">${featured}${items}${pagination}</main>`;
}

const html = body => new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

test('counts only list titles on first and last pages', async t => {
  const request = t.mock.method(globalThis, 'fetch', async url =>
    html(url.endsWith('&page=30') ? list(4, 30, 30) : list(25, 1, 30)));
  assert.equal(await discussionCount(repo), 729);
  assert.deepEqual(request.mock.calls.map(c => c.arguments[0]), [
    'https://github.com/demo/project/discussions?discussions_q=',
    'https://github.com/demo/project/discussions?discussions_q=&page=30'
  ]);
  for (const { arguments: [, opts] } of request.mock.calls) {
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.credentials, 'omit');
    assert.ok(opts.signal instanceof AbortSignal);
  }
});

test('a short single page needs only one request', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => html(list(7)));
  assert.equal(await discussionCount(repo), 7);
  assert.equal(request.mock.callCount(), 1);
});

test('rejects missing, ambiguous, truncated or changed pagination', async t => {
  let first, last;
  t.mock.method(globalThis, 'fetch', async url => html(url.includes('&page=') ? last : first));
  for (first of [list(0), list(25), list(24, 1, 2), list(5).replace('</main>', ''),
    list(5).replace('value=""', 'value="is:open "'),
    list(2).replaceAll(path + '/2', path + '/1'), list(25, 1, 2).replace('page=2', 'page=3')]) {
    assert.equal(await discussionCount(repo), undefined);
  }
  first = list(25, 1, 2);
  for (last of [list(0, 2, 2), list(3), list(3, 1, 2), list(25, 2, 3), list(26, 2, 2)]) {
    assert.equal(await discussionCount(repo), undefined);
  }
});

test('invalid paths never reach GitHub', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => html(list(1)));
  for (const value of ['', undefined, 'demo/..', 'demo/%2e%2e', 'demo/a/b', 'x/y?foo', 'https://github.com/x/y']) {
    assert.equal(await discussionCount(value), undefined);
  }
  assert.equal(request.mock.callCount(), 0);
});

test('network errors, rate limits and non-HTML replies leave the count unknown', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => { throw new Error('timeout'); });
  assert.equal(await discussionCount(repo), undefined);
  request.mock.mockImplementation(async () => new Response('', { status: 429 }));
  assert.equal(await discussionCount(repo), undefined);
  request.mock.mockImplementation(async () => new Response(list(2)));
  assert.equal(await discussionCount(repo), undefined);
});
