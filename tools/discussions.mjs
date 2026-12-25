import { parseRepo } from '../src/data.mjs';

// The public discussion index lists 25 threads per page. Featured threads
// above the list link to the same discussions and must not be counted twice.
const PAGE_SIZE = 25;

async function readPage(path, page, signal) {
  // The unfiltered "All" link uses an explicit empty query. Omitting it
  // can produce an is:open filter and silently exclude closed discussions.
  const url = 'https://github.com' + path + '?discussions_q=' + (page === 1 ? '' : '&page=' + page);
  const pageLink = path + '?discussions_q=&amp;page=';
  const response = await fetch(url, {
    headers: { Accept: 'text/html' }, credentials: 'omit', redirect: 'error', signal
  });
  if (!response.ok || !/^text\/html\b/i.test(response.headers.get('content-type'))) {
    await response.body?.cancel();
    return;
  }
  const html = await response.text();
  if (!html.includes('</main>') || !html.includes('name="discussions_q" value=""')) return;

  let pages;
  const numbers = new Set();
  for (const [tag] of html.matchAll(/<a\b[^>]*>/g)) {
    const href = tag.match(/\shref="([^"]+)"/)?.[1];
    if (tag.includes('data-total-pages=')) {
      if (pages || href !== pageLink + page || !tag.includes('aria-current="page"')) return;
      pages = Number(tag.match(/data-total-pages="(\d+)"/)?.[1]);
      if (!Number.isSafeInteger(pages) || pages < page) return;
    }
    if (!tag.includes('data-hovercard-type="discussion"') || !tag.includes('js-navigation-open')) continue;
    if (!href?.startsWith(path + '/')) return;
    const number = href.slice(path.length + 1);
    if (!/^\d+$/.test(number) || numbers.has(number)) return;
    numbers.add(number);
  }

  const rows = numbers.size;
  if (!rows || rows > PAGE_SIZE) return;
  if (!pages) {
    // A short page without pagination is complete. A full page without
    // pagination could also mean the paginator markup changed.
    if (page !== 1 || rows === PAGE_SIZE || html.includes('page=2"')) return;
    pages = 1;
  }
  if (!Number.isSafeInteger(pages * PAGE_SIZE)) return;
  if (pages > page && (rows !== PAGE_SIZE || !html.includes(`href="${pageLink}${pages}"`))) return;
  return { pages, rows };
}

export async function discussionCount(repo) {
  if (typeof repo !== 'string' || !repo || parseRepo(repo) !== repo) return;
  const path = '/' + repo + '/discussions';
  const signal = AbortSignal.timeout(7_500);
  try {
    const first = await readPage(path, 1, signal);
    if (!first || first.pages === 1) return first?.rows;
    const last = await readPage(path, first.pages, signal);
    if (last?.pages === first.pages) return (first.pages - 1) * PAGE_SIZE + last.rows;
  } catch {
    // Optional statistic. A failed request must not turn into a zero count.
  }
}
