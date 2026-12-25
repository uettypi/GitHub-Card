import { parseRepo } from '../src/data.mjs';

// GitHub's public repository sidebar is an optional source, not a stable API.
// Keep the REST data if the sidebar is missing or its response format changes.
export async function extraStats(repo) {
  if (typeof repo !== 'string' || !repo || parseRepo(repo) !== repo) return {};
  try {
    const response = await fetch(`https://github.com/${repo}/_sidebar`, {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(5_000)
    });
    if (!response.ok || !/^application\/json\b/i.test(response.headers.get('content-type'))) {
      await response.body?.cancel();
      return {};
    }
    const sidebar = await response.json();
    const stats = {};
    const usedBy = sidebar?.usedBy?.dependentCount;
    const contributors = sidebar?.contributors?.contributorCount;
    if (Number.isSafeInteger(usedBy) && usedBy >= 0) stats.usedBy = usedBy;
    if (Number.isSafeInteger(contributors) && contributors >= 0) stats.contributors = contributors;
    return stats;
  } catch {
    return {};
  }
}
