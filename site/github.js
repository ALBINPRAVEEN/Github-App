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
    issues: (a,b) => (b.open_issues_count||0)-(a.open_issues_count||0),
    pushed: (a,b) => String(b.pushed_at||'').localeCompare(String(a.pushed_at||'')),
    name: (a, b) => a.name.localeCompare(b.name),
    updated: (a, b) => String(b.updated_at).localeCompare(String(a.updated_at)),
  };
  return matches.sort((a, b) => (sorts[sort] || sorts.updated)(a, b) || a.name.localeCompare(b.name));
}

export function validRepoName(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_.-]{1,100}$/.test(value) && value !== '.' && value !== '..';
}
export async function loadRepoDetail(owner, repo, {signal, fetcher=fetch}={}) {
  if (!validUsername(owner) || !validRepoName(repo)) throw new GitHubError('Invalid repository identifier.',400);
  const path='/repos/'+encodeURIComponent(owner)+'/'+encodeURIComponent(repo);
  const [languages,commits,releases]=await Promise.allSettled([
    request(path+'/languages',signal,fetcher),request(path+'/commits?per_page=5',signal,fetcher),request(path+'/releases?per_page=3',signal,fetcher)
  ]);
  const value=(r,def)=>r.status==='fulfilled'?r.value:def;
  return {languages:value(languages,{}),commits:value(commits,[]),releases:value(releases,[]),errors:[['languages',languages],['commits',commits],['releases',releases]].filter(([,r])=>r.status==='rejected').map(([name,r])=>({name,message:r.reason?.message||'Unavailable'}))};
}
export async function loadEvents(username,{signal,fetcher=fetch}={}) {
  if(!validUsername(username))throw new GitHubError('Enter a valid GitHub username.',400);
  const events=await request('/users/'+encodeURIComponent(username)+'/events/public?per_page=100',signal,fetcher);
  if(!Array.isArray(events))throw new GitHubError('Unexpected public activity response.',502);
  return events;
}
export function repoPulse(repos,days=90,now=new Date()) {
  const start=new Date(now);start.setUTCHours(0,0,0,0);start.setUTCDate(start.getUTCDate()-days+1);
  const counts=Array.from({length:days},(_,i)=>{const d=new Date(start);d.setUTCDate(d.getUTCDate()+i);return {date:d.toISOString().slice(0,10),count:0};});
  const byDate=new Map(counts.map(x=>[x.date,x]));
  for(const r of repos){const d=new Date(r.pushed_at);if(!Number.isNaN(d.getTime())&&byDate.has(d.toISOString().slice(0,10)))byDate.get(d.toISOString().slice(0,10)).count++;}
  return counts;
}
export function filterAdvanced(repos,{query='',kind='original',sort='updated',language='all',status='all',saved=[],onlySaved=false}={}) {
  const subset=repos.filter(r=>(language==='all'||(r.language||'Unclassified')===language)&&(status==='all'||(status==='archived'?r.archived===true:!r.archived))&&(!onlySaved||saved.includes(String(r.id))));
  return filterRepos(subset,query,kind,sort);
}
export function languageBreakdown(languages) {
  const entries=Object.entries(languages||{}).filter(([k,v])=>typeof k==='string'&&Number.isFinite(v)&&v>0).sort((a,b)=>b[1]-a[1]);
  const total=entries.reduce((s,[,n])=>s+n,0);
  return entries.map(([name,bytes])=>({name,bytes,percent:total?bytes/total*100:0}));
}
export function exportReposCsv(repos) {
  const cell=value=>{let s=String(value??'');if(/^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
  return [['name','description','language','stars','forks','open_issues_and_prs','archived','last_push','url'],...repos.map(r=>[r.name,r.description,r.language,r.stargazers_count,r.forks_count,r.open_issues_count,r.archived,r.pushed_at,safeGithubUrl(r.html_url)||''])].map(row=>row.map(cell).join(',')).join('\r\n');
}

// Stable language accents shared by summary charts, project cards and code charts.
const languageColors = new Map(Object.entries({
  JavaScript: '#e9a422', TypeScript: '#3985dd', Python: '#3f94ca', HTML: '#e66c43',
  CSS: '#a16ae0', Shell: '#2bb99b', PowerShell: '#6587e6', Java: '#e89442',
  Go: '#1ba6bd', Rust: '#d17252', Ruby: '#cf5574', PHP: '#8377da',
  'C#': '#64b663', 'C++': '#d56ba2', C: '#8291ad', Swift: '#e97553',
  Kotlin: '#a55ee2', Dart: '#1eafc0', Vue: '#36bb8d', Svelte: '#eb774c',
  Unclassified: '#8b98ad', Other: '#9aa7bb'
}));
const fallbackColors = ['#6880de', '#30b6a0', '#db8d49', '#d66c9e', '#9a71dd', '#39a6c6'];
export function languageColor(name) {
  const label = String(name || 'Unclassified');
  if (languageColors.has(label)) return languageColors.get(label);
  let hash = 0;
  for (const char of label) hash = (Math.imul(hash, 31) + char.codePointAt(0)) >>> 0;
  return fallbackColors[hash % fallbackColors.length];
}

// Daily public activity from GitHub's events feed (GitHub keeps roughly the last 30 days).
export function activitySeries(events, days = 30, now = new Date()) {
  const series = repoPulse([], days, now).map(({ date }) => ({ date, pushes: 0, opened: 0, merged: 0 }));
  const byDate = new Map(series.map(day => [day.date, day]));
  for (const event of events || []) {
    const day = byDate.get(String(event.created_at || '').slice(0, 10));
    if (!day) continue;
    if (event.type === 'PushEvent') day.pushes++;
    if (event.type !== 'PullRequestEvent') continue;
    const action = event.payload?.action;
    if (action === 'opened') day.opened++;
    if (action === 'merged' || action === 'closed' && event.payload?.pull_request?.merged) day.merged++;
  }
  return series;
}

export function monthlyCreated(repos, months = 12, now = new Date()) {
  const series = Array.from({ length: months }, (_, i) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months + 1 + i, 1));
    return { month: date.toISOString().slice(0, 7), count: 0 };
  });
  const byMonth = new Map(series.map(item => [item.month, item]));
  for (const repo of repos) {
    const item = byMonth.get(String(repo.created_at || '').slice(0, 7));
    if (item) item.count++;
  }
  return series;
}

// Housekeeping gaps in original, non-archived repositories.
export function repoHealth(repos, now = new Date()) {
  const active = repos.filter(repo => !repo.fork && !repo.archived);
  const yearAgo = new Date(now);
  yearAgo.setUTCFullYear(yearAgo.getUTCFullYear() - 1);
  return {
    total: active.length,
    checks: [
      { label: 'Missing a description', repos: active.filter(r => !r.description) },
      { label: 'No license detected', repos: active.filter(r => !r.license) },
      { label: 'No push in over a year', repos: active.filter(r => r.pushed_at && new Date(r.pushed_at) < yearAgo) },
    ],
  };
}

// GitHub's contribution calendar needs a signed-in API, so it is read from a public
// third-party mirror of the profile page. Callers must handle it being unavailable.
export async function loadContributions(username, { signal, fetcher = fetch } = {}) {
  if (!validUsername(username)) throw new GitHubError('Enter a valid GitHub username.', 400);
  const response = await fetcher('https://github-contributions-api.jogruber.de/v4/' + encodeURIComponent(username) + '?y=last', { signal });
  if (!response.ok) throw new GitHubError('Contribution calendar is unavailable.', response.status);
  const data = await response.json();
  if (!Array.isArray(data?.contributions)) throw new GitHubError('Contribution calendar is unavailable.', 502);
  return data.contributions
    .filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day?.date) && Number.isFinite(day.count))
    .map(day => ({ date: day.date, count: Math.max(0, day.count), level: Math.min(4, Math.max(0, Number(day.level) || 0)) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export async function loadOrgs(username, { signal, fetcher = fetch } = {}) {
  if (!validUsername(username)) throw new GitHubError('Enter a valid GitHub username.', 400);
  const orgs = await request('/users/' + encodeURIComponent(username) + '/orgs', signal, fetcher);
  return Array.isArray(orgs) ? orgs.filter(org => validUsername(org?.login || '')) : [];
}

// A day with no contributions yet (today) does not break the current streak.
export function streaks(days) {
  let longest = 0, run = 0;
  for (const day of days) {
    run = day.count > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  let current = 0;
  let i = days.length - 1;
  if (i >= 0 && !days[i].count) i--;
  while (i >= 0 && days[i].count > 0) { current++; i--; }
  return { current, longest };
}
