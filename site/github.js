const API_ROOT = 'https://api.github.com';
const MAX_PAGES = 10;
export const DEFAULT_USER = 'ALBINPRAVEEN';

export function validUsername(value) {
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(value) && !value.includes('--');
}

export function safeGithubUrl(value, avatar = false) {
  try {
    const url = new URL(value);
    const hosts = avatar ? ['avatars.githubusercontent.com', 'github.com'] : ['github.com', 'gist.github.com'];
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
    size: (a,b) => (b.size||0)-(a.size||0),
    watchers: (a,b) => (b.watchers_count||0)-(a.watchers_count||0),
    created: (a,b) => String(b.created_at||'').localeCompare(String(a.created_at||'')),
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
  const [languages,commits,releases,contributors]=await Promise.allSettled([
    request(path+'/languages',signal,fetcher),request(path+'/commits?per_page=5',signal,fetcher),request(path+'/releases?per_page=3',signal,fetcher),request(path+'/contributors?per_page=8',signal,fetcher)
  ]);
  const value=(r,def)=>r.status==='fulfilled'?r.value:def;
  return {languages:value(languages,{}),commits:value(commits,[]),releases:value(releases,[]),contributors:value(contributors,[]),errors:[['languages',languages],['commits',commits],['releases',releases],['contributors',contributors]].filter(([,r])=>r.status==='rejected').map(([name,r])=>({name,message:r.reason?.message||'Unavailable'}))};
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
export function filterAdvanced(repos,{query='',kind='original',sort='updated',language='all',status='all',saved=[],onlySaved=false,topic='all',homepage='all',license='all'}={}) {
  const subset=repos.filter(r=>(language==='all'||(r.language||'Unclassified')===language)&&(status==='all'||(status==='archived'?r.archived===true:!r.archived))&&(!onlySaved||saved.includes(String(r.id)))&&(topic==='all'||(Array.isArray(r.topics)&&r.topics.includes(topic)))&&(homepage==='all'||(homepage==='yes'?Boolean(r.homepage):!r.homepage))&&(license==='all'||(license==='yes'?Boolean(r.license?.spdx_id&&r.license.spdx_id!=='NOASSERTION'):!(r.license?.spdx_id&&r.license.spdx_id!=='NOASSERTION'))));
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


export function topicCounts(repos, limit = 12) {
  const counts = new Map();
  for (const repo of repos) for (const topic of Array.isArray(repo.topics) ? repo.topics : []) {
    if (typeof topic === 'string' && topic) counts.set(topic, (counts.get(topic) || 0) + 1);
  }
  return [...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0, limit);
}
export function topRepositories(repos, limit = 5) {
  return repos.filter(r=>!r.fork).slice().sort((a,b)=>(b.stargazers_count||0)-(a.stargazers_count||0)||(b.forks_count||0)-(a.forks_count||0)||a.name.localeCompare(b.name)).slice(0,limit);
}
export function repoInsights(repos) {
  const originals = repos.filter(r=>!r.fork);
  const pct = n => originals.length ? Math.round(n/originals.length*100) : 0;
  const withDescription = originals.filter(r=>r.description).length;
  const withLicense = originals.filter(r=>r.license?.spdx_id && r.license.spdx_id!=='NOASSERTION').length;
  const withHomepage = originals.filter(r=>r.homepage).length;
  const withTopics = originals.filter(r=>Array.isArray(r.topics)&&r.topics.length).length;
  return {
    total: originals.length, withDescription, withLicense, withHomepage, withTopics,
    descriptionPercent: pct(withDescription), licensePercent: pct(withLicense),
    homepagePercent: pct(withHomepage), topicsPercent: pct(withTopics),
    archived: originals.filter(r=>r.archived).length,
    openIssues: originals.reduce((s,r)=>s+(Number(r.open_issues_count)||0),0),
    totalSizeKb: originals.reduce((s,r)=>s+(Number(r.size)||0),0),
  };
}
export function exportReposJson(profile, repos) {
  return JSON.stringify({ exportedAt: new Date().toISOString(), profile: profile ? {
    login: profile.login, name: profile.name || null, publicRepos: profile.public_repos,
    followers: profile.followers, following: profile.following, profileUrl: safeGithubUrl(profile.html_url),
  } : null, repositories: repos.map(r=>({
    name:r.name, description:r.description||null, language:r.language||null,
    topics:Array.isArray(r.topics)?r.topics:[], stars:r.stargazers_count||0, forks:r.forks_count||0,
    openIssuesAndPrs:r.open_issues_count||0, archived:Boolean(r.archived), fork:Boolean(r.fork),
    license:r.license?.spdx_id||null, homepage:r.homepage||null, lastPush:r.pushed_at||null,
    url:safeGithubUrl(r.html_url),
  })) }, null, 2);
}
export function profileSummary(profile, repos) {
  const s = summarize(repos);
  return `${profile.name||profile.login} (@${profile.login}) — ${profile.public_repos||0} public repos, ${s.original} original loaded, ${s.stars} stars, ${s.forks} forks, ${profile.followers||0} followers. Top languages: ${s.languages.map(([n,c])=>`${n} (${c})`).join(', ')||'none'}.`;
}
export async function loadRateLimit({signal, fetcher=fetch}={}) {
  const data = await request('/rate_limit', signal, fetcher);
  const core = data?.resources?.core || data?.rate;
  if (!core) throw new GitHubError('Rate limit data unavailable.', 502);
  return { limit: core.limit||0, remaining: core.remaining||0, reset: core.reset||0 };
}

// --- Public profile extras (followers, orgs, gists, starred, trending) ---
const USER_LISTS = {
  followers: u => '/users/' + u + '/followers?per_page=100',
  following: u => '/users/' + u + '/following?per_page=100',
  organizations: u => '/users/' + u + '/orgs?per_page=100',
  gists: u => '/users/' + u + '/gists?per_page=100',
  starred: u => '/users/' + u + '/starred?per_page=100',
};
export async function loadUserList(username, kind, { signal, fetcher = fetch } = {}) {
  if (!validUsername(username)) throw new GitHubError('Enter a valid GitHub username.', 400);
  if (!USER_LISTS[kind]) throw new GitHubError('Unknown profile list.', 400);
  const data = await request(USER_LISTS[kind](encodeURIComponent(username)), signal, fetcher);
  if (!Array.isArray(data)) throw new GitHubError('Unexpected response from GitHub.', 502);
  return data;
}
export async function loadProfileExtras(username, { signal, fetcher = fetch } = {}) {
  const kinds = Object.keys(USER_LISTS);
  const settled = await Promise.allSettled(kinds.map(kind => loadUserList(username, kind, { signal, fetcher })));
  const extras = {}, errors = [];
  kinds.forEach((kind, i) => {
    if (settled[i].status === 'fulfilled') extras[kind] = settled[i].value;
    else { extras[kind] = []; errors.push({ name: kind, message: settled[i].reason?.message || 'Unavailable' }); }
  });
  return { ...extras, errors };
}
export function trendingQuery(days = 30, now = new Date()) {
  const span = [7, 30, 90].includes(Number(days)) ? Number(days) : 30;
  const since = new Date(now); since.setUTCDate(since.getUTCDate() - span);
  return 'created:>' + since.toISOString().slice(0, 10) + ' stars:>20';
}
export async function loadTrending(days = 30, { signal, fetcher = fetch, now = new Date() } = {}) {
  const q = encodeURIComponent(trendingQuery(days, now));
  const data = await request('/search/repositories?q=' + q + '&sort=stars&order=desc&per_page=8', signal, fetcher);
  if (!Array.isArray(data?.items)) throw new GitHubError('Unexpected trending response.', 502);
  return data.items;
}
export async function searchGitHub(query, type = 'repositories', { signal, fetcher = fetch } = {}) {
  const q = String(query || '').trim().slice(0, 120);
  if (!q) throw new GitHubError('Enter a search term.', 400);
  const kind = type === 'users' ? 'users' : 'repositories';
  const data = await request('/search/' + kind + '?q=' + encodeURIComponent(q) + '&per_page=12', signal, fetcher);
  if (!Array.isArray(data?.items)) throw new GitHubError('Unexpected search response.', 502);
  return data.items;
}
export async function loadReleases(owner, repos, { signal, fetcher = fetch, limit = 5 } = {}) {
  if (!validUsername(owner)) throw new GitHubError('Invalid repository owner.', 400);
  const targets = topRepositories(repos || [], limit).filter(r => validRepoName(r.name));
  const settled = await Promise.allSettled(targets.map(r =>
    request('/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(r.name) + '/releases?per_page=3', signal, fetcher)
      .then(list => (Array.isArray(list) ? list : []).map(rel => ({ ...rel, repo: r.name })))));
  const releases = settled.flatMap(r => r.status === 'fulfilled' ? r.value : []);
  return releases.sort((a, b) => String(b.published_at || '').localeCompare(String(a.published_at || ''))).slice(0, 12);
}
export async function loadLanguageBytes(owner, repos, { signal, fetcher = fetch, limit = 10 } = {}) {
  if (!validUsername(owner)) throw new GitHubError('Invalid repository owner.', 400);
  const targets = topRepositories(repos || [], limit).filter(r => validRepoName(r.name));
  const settled = await Promise.allSettled(targets.map(r =>
    request('/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(r.name) + '/languages', signal, fetcher)));
  const totals = {};
  let sampled = 0;
  for (const r of settled) {
    if (r.status !== 'fulfilled' || !r.value || typeof r.value !== 'object') continue;
    sampled++;
    for (const [name, bytes] of Object.entries(r.value)) {
      if (Number.isFinite(bytes) && bytes > 0) totals[name] = (totals[name] || 0) + bytes;
    }
  }
  return { languages: totals, sampled, requested: targets.length };
}
export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1024 ** 2) return (n / 1024).toFixed(1) + ' KB';
  if (n < 1024 ** 3) return (n / 1024 ** 2).toFixed(1) + ' MB';
  return (n / 1024 ** 3).toFixed(2) + ' GB';
}
export function gistTitle(gist) {
  if (gist?.description) return gist.description;
  const files = gist?.files ? Object.keys(gist.files) : [];
  return files[0] || 'Untitled gist';
}
