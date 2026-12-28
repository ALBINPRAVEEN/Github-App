const API_ROOT = 'https://api.github.com';
const MAX_PAGES = 10;
export const DEFAULT_USER = 'ALBINPRAVEEN';

export function validUsername(value) {
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(value) && !value.includes('--');
}

export function safeGithubUrl(value, avatar = false) {
  try {
    const url = new URL(value);
    const hosts = avatar ? ['avatars.githubusercontent.com', 'github.com'] : ['github.com'];
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      hosts.includes(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
}

export class GitHubError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(path, signal, fetcher) {
  let response;
  try {
    response = await fetcher(API_ROOT + path, {
      signal,
      headers: { Accept: 'application/vnd.github+json' },
    });
  } catch (error) {
    if (error.name === 'AbortError' || signal?.aborted) throw error;
    throw new GitHubError('Unable to connect to GitHub. Check your connection and retry.', 0);
  }
  if (response.status === 404) throw new GitHubError('GitHub profile not found. Check the username and try again.', 404);
  if (response.status === 429 || response.status === 403) {
    const retry = Number(response.headers.get('x-ratelimit-reset'));
    const time = retry > Date.now() / 1000 ? ' Try again after ' +
      new Date(retry * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '.' : ' Please try again later.';
    throw new GitHubError('GitHub temporarily limited public API requests.' + time, response.status);
  }
  if (!response.ok) throw new GitHubError('GitHub is temporarily unavailable. Please retry.', response.status);
  return response.json();
}

export async function loadProfile(username, { signal, fetcher = fetch } = {}) {
  if (!validUsername(username)) throw new GitHubError('Enter a valid GitHub username.', 400);
  const profile = await request('/users/' + encodeURIComponent(username), signal, fetcher);
  if (!profile?.login || !validUsername(profile.login)) throw new GitHubError('Unexpected profile response from GitHub.', 502);
  const total = Math.max(0, Number(profile.public_repos) || 0);
  const repos = [];
  for (let page = 1; page <= Math.min(MAX_PAGES, Math.ceil(total / 100)); page++) {
    const batch = await request('/users/' + encodeURIComponent(profile.login) +
      '/repos?type=owner&sort=updated&direction=desc&per_page=100&page=' + page, signal, fetcher);
    if (!Array.isArray(batch)) throw new GitHubError('Unexpected repository response from GitHub.', 502);
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  const unique = [...new Map(repos.map(repo => [repo.id, repo])).values()];
  return { profile, repos: unique, partial: unique.length < total };
}

export function summarize(repos) {
  const originals = repos.filter(repo => !repo.fork);
  const languages = new Map();
  let stars = 0, forks = 0;
  for (const repo of originals) {
    const language = repo.language || 'Unclassified';
    languages.set(language, (languages.get(language) || 0) + 1);
    stars += Number(repo.stargazers_count) || 0;
    forks += Number(repo.forks_count) || 0;
  }
  const ranked = [...languages].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const top = ranked.slice(0, 5);
  if (ranked.length > 5) top.push(['Other', ranked.slice(5).reduce((sum, [, count]) => sum + count, 0)]);
  return { original: originals.length, forked: repos.length - originals.length, stars, forks, languages: top };
}

export function filterRepos(repos, query = '', kind = 'original', sort = 'updated') {
  const search = query.trim().toLowerCase();
  const matches = repos.filter(repo => {
    if (kind === 'original' && repo.fork || kind === 'forks' && !repo.fork) return false;
    return !search || [repo.name, repo.description, repo.language].some(value => String(value || '').toLowerCase().includes(search));
  });
  const sorts = {
    stars: (a, b) => b.stargazers_count - a.stargazers_count,
    forks: (a, b) => b.forks_count - a.forks_count,
    name: (a, b) => a.name.localeCompare(b.name),
    updated: (a, b) => String(b.updated_at).localeCompare(String(a.updated_at)),
  };
  return matches.sort((a, b) => (sorts[sort] || sorts.updated)(a, b) || a.name.localeCompare(b.name));
}
