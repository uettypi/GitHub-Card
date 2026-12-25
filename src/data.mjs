export const REFRESH = 120_000;
const DETAIL_REFRESH = 15 * 60_000;
const API = 'https://api.github.com';

export function parseRepo(value) {
  const path = String(value ?? '').trim()
    .replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, '')
    .split(/[?#]/)[0].replace(/\/$/, '').replace(/\.git$/i, '');
  const valid = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?\/[a-z\d_.-]{1,100}$/i;
  return valid.test(path) && !/\/\.{1,2}$/.test(path) ? path : '';
}

export function humanCount(n) {
  if (!Number.isSafeInteger(n) || n < 0) return '—';
  if (n >= 1_000_000) return Math.round(n / 1_000_000) + 'm';
  if (n >= 1_000) return Math.round(n / 1_000) + 'k';
  return String(n);
}

// With one result per page, the final page number is the total.
export function pageCount({ body, headers }) {
  if (body === null) return 0;
  const links = headers.get('link') || '';
  const last = links.match(/<([^>]+)>;\s*rel="last"/);
  if (last) {
    const count = Number(new URL(last[1]).searchParams.get('page'));
    if (Number.isSafeInteger(count) && count > 0) return count;
  }
  if (links.includes('rel="next"') || !Array.isArray(body)) throw new Error('Incomplete list');
  return body.length;
}

const blockedUntil = new Map();
async function get(path) {
  const bucket = path.startsWith('/search/') ? 'search' : 'core';
  const until = blockedUntil.get(bucket);
  if (until > Date.now()) throw Object.assign(new Error('Rate limit'), { status: 429, until });
  if (until) blockedUntil.delete(bucket);
  const response = await fetch(API + path, {
    credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(12_000)
  });
  const { headers, status } = response;
  if (status === 429 || status === 403 || headers.get('x-ratelimit-remaining') === '0') {
    const wait = Number(headers.get('retry-after')) * 1000;
    const reset = Number(headers.get('x-ratelimit-reset')) * 1000;
    blockedUntil.set(bucket, wait > 0 ? Date.now() + wait :
      reset > Date.now() ? reset + 1000 : Date.now() + REFRESH);
  }
  if (!response.ok) {
    throw Object.assign(new Error('GitHub HTTP ' + status), { status, until: blockedUntil.get(bucket) });
  }
  return { headers, body: status === 204 ? null : await response.json() };
}

// GitHub counts pull requests in open_issues_count. Subtract the open PR
// count from the same repository, using issue search if pagination is missing.
async function issues(repo) {
  if (!repo.has_issues || repo.open_issues_count === 0) return 0;
  try {
    const pulls = pageCount(await get('/repos/' + repo.full_name + '/pulls?state=open&per_page=1'));
    const total = repo.open_issues_count - pulls;
    if (Number.isSafeInteger(total) && total >= 0) return total;
  } catch { /* The search API has an independent request budget. */ }
  const query = encodeURIComponent('repo:' + repo.full_name + ' is:issue is:open');
  const { body } = await get('/search/issues?q=' + query + '&per_page=1');
  if (body.incomplete_results || !Number.isSafeInteger(body.total_count)) {
    throw new Error('Incomplete search');
  }
  return body.total_count;
}

export async function readRepo(name, previous, force = false, extra = null, preview = null) {
  const id = parseRepo(name);
  if (!id) throw new TypeError('Invalid repository');
  const { body: repo } = await get('/repos/' + id);
  const canonical = parseRepo(repo.full_name);
  if (!canonical || !Number.isSafeInteger(repo.stargazers_count)) throw new Error('Invalid repository data');
  const path = '/repos/' + canonical;
  const old = previous?.id === repo.id ? previous : {};
  const refreshDetails = force || !old.detailsAt || Date.now() - old.detailsAt >= DETAIL_REFRESH ||
    old.pushedAt !== repo.pushed_at;
  const result = {
    id: repo.id, name: canonical, description: repo.description || '', avatar: repo.owner.avatar_url,
    stars: repo.stargazers_count, forks: repo.forks_count, pushedAt: repo.pushed_at,
    contributors: old.contributors, languages: old.languages, issues: old.issues,
    detailsAt: old.detailsAt, partial: false
  };
  // Start the avatar download and show the repository even on a slow connection.
  preview?.({ ...result, usedBy: old.usedBy, discussions: old.discussions });

  const update = async (key, request) => {
    try { result[key] = await request; }
    catch {
      result.partial = true;
      result.detailsAt = null;
    }
  };
  const tasks = [];
  if (force || old.openItems !== repo.open_issues_count || old.issues == null ||
      !old.issuesAt || Date.now() - old.issuesAt >= 2 * REFRESH) {
    tasks.push(issues(repo).then(count => {
      result.issues = count;
      result.openItems = repo.open_issues_count;
      result.issuesAt = Date.now();
    }).catch(() => { result.partial = true; }));
  } else {
    result.openItems = old.openItems;
    result.issuesAt = old.issuesAt;
  }
  if (refreshDetails) {
    result.detailsAt = Date.now();
    tasks.push(
      update('contributors', get(path + '/contributors?per_page=1&anon=true').then(pageCount)),
      update('languages', get(path + '/languages').then(r => r.body))
    );
  }
  const sidebar = extra ? extra(canonical, repo.has_discussions).catch(() => null) : null;
  await Promise.all(tasks);
  if (extra) preview?.({ ...result, usedBy: old.usedBy, discussions: old.discussions });
  const data = await sidebar;
  if (extra && !data) {
    result.usedBy = old.usedBy;
    result.discussions = old.discussions;
  } else if (data) {
    for (const key of ['usedBy', 'discussions', 'contributors']) {
      if (Number.isSafeInteger(data[key]) && data[key] >= 0) result[key] = data[key];
    }
  }
  result.updatedAt = Date.now();
  return result;
}
