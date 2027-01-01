import test from 'node:test';
import assert from 'node:assert/strict';
import { validUsername, safeGithubUrl, loadProfile, summarize, filterRepos } from '../site/github.js';

const repo = (id, name, language, stars, forks, fork = false) => ({
  id, name, language, stargazers_count: stars, forks_count: forks, fork, updated_at: '2026-01-01T00:00:00Z'
});
const sample = [repo(1, 'alpha', 'CSS', 5, 1), repo(2, 'beta', 'Python', 12, 3), repo(3, 'gamma', null, 0, 0), repo(4, 'delta', 'Python', 99, 9, true)];
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers });

test('username validation rejects paths and malformed values', () => {
  for (const name of ['albin-praveen', 'octocat', 'A', 'a'.repeat(39)]) assert.equal(validUsername(name), true);
  for (const name of ['-a', 'a-', 'a--b', 'a/b', 'a?b', '', 'a'.repeat(40)]) assert.equal(validUsername(name), false);
});
test('only safe HTTPS GitHub links are accepted', () => {
  assert.equal(safeGithubUrl('https://github.com/a/b'), 'https://github.com/a/b');
  assert.equal(safeGithubUrl('javascript:alert(1)'), null);
  assert.equal(safeGithubUrl('https://github.com.evil.test/'), null);
  assert.equal(safeGithubUrl('https://avatars.githubusercontent.com/u/1', true), 'https://avatars.githubusercontent.com/u/1');
  assert.equal(safeGithubUrl('https://github.com:444/a'), null);
});
test('insights exclude forks from language, star and received-fork totals', () => {
  const result = summarize(sample);
  assert.equal(result.original, 3); assert.equal(result.forked, 1);
  assert.equal(result.stars, 17); assert.equal(result.forks, 4);
  assert.equal(result.languages.reduce((sum, [, count]) => sum + count, 0), 3);
});
test('language ranking groups remaining languages', () => {
  const result = summarize(Array.from({ length: 10 }, (_, i) => repo(i, 'repo-' + i, 'language-' + i, 0, 0)));
  assert.deepEqual(result.languages.at(-1), ['Other', 5]);
  assert.deepEqual(summarize([]), { original: 0, forked: 0, stars: 0, forks: 0, languages: [] });
});
test('search, sorting and fork filters work without mutating source', () => {
  assert.deepEqual(filterRepos(sample, 'Python', 'all', 'stars').map(r => r.name), ['delta', 'beta']);
  assert.deepEqual(filterRepos(sample, '', 'forks').map(r => r.name), ['delta']);
  assert.deepEqual(filterRepos(sample, '', 'original', 'name').map(r => r.name), ['alpha', 'beta', 'gamma']);
  assert.equal(sample[0].name, 'alpha');
});
test('pagination loads all available public repositories', async () => {
  const calls = [];
  const fetcher = async url => {
    calls.push(url);
    if (!url.includes('/repos?')) return json({ login: 'octocat', public_repos: 101 });
    const page = new URL(url).searchParams.get('page');
    return json(Array.from({ length: page === '1' ? 100 : 1 }, (_, i) => repo((Number(page)-1)*100+i, 'repo-' + i, 'CSS', 0, 0)));
  };
  const result = await loadProfile('octocat', { fetcher });
  assert.equal(calls.length, 3); assert.equal(result.repos.length, 101); assert.equal(result.partial, false);
});
test('pagination caps at 1000 and identifies partial data', async () => {
  let page = 0;
  const fetcher = async url => !url.includes('/repos?') ? json({ login: 'octocat', public_repos: 1200 }) :
    json(Array.from({ length: 100 }, (_, i) => repo(page++ * 100 + i, 'repo-' + i, 'CSS', 0, 0)));
  const result = await loadProfile('octocat', { fetcher });
  assert.equal(result.repos.length, 1000); assert.equal(result.partial, true);
});
test('missing profiles, rate limits and offline requests report errors', async () => {
  await assert.rejects(loadProfile('octocat', { fetcher: async () => json({}, 404) }), /not found/);
  await assert.rejects(loadProfile('octocat', { fetcher: async () => json({}, 403) }), /limited public API/);
  await assert.rejects(loadProfile('octocat', { fetcher: async () => { throw new Error('offline'); } }), /Unable to connect/);
});

test('advanced filters, pulse dates and CSV export are accurate and safe', async () => {
 const {filterAdvanced,repoPulse,exportReposCsv,languageBreakdown}=await import('../site/github.js');
 const data=[{...sample[0],language:'CSS',archived:true,pushed_at:'2026-12-28T12:00:00Z',description:'=HYPERLINK("bad")'},{...sample[1],language:'Python',archived:false,pushed_at:'2026-12-27T11:00:00Z'}];
 assert.equal(filterAdvanced(data,{kind:'all',language:'CSS',status:'archived'}).length,1);
 assert.equal(filterAdvanced(data,{kind:'all',saved:[String(data[1].id)],onlySaved:true}).length,1);
 const pulse=repoPulse(data,3,new Date('2026-12-28T18:00:00Z'));assert.deepEqual(pulse.map(x=>x.count),[0,1,1]);
 assert.match(exportReposCsv(data),/"'=HYPERLINK/);assert.equal(languageBreakdown({CSS:20,JavaScript:80})[0].percent,80);
});
test('repository details are constrained to validated endpoints and partial failures remain usable',async()=>{
 const {loadRepoDetail,loadEvents}=await import('../site/github.js');
 const calls=[];
 const fetcher=async url=>{calls.push(url);return url.includes('languages')?json({JavaScript:100}):url.includes('commits')?json({},404):json([]);};
 const detail=await loadRepoDetail('octocat','hello-world',{fetcher});assert.equal(detail.languages.JavaScript,100);assert.deepEqual(detail.commits,[]);assert.equal(detail.errors[0].name,'commits');assert.equal(calls.length,4);
 await assert.rejects(loadRepoDetail('octocat','../bad',{fetcher}),/Invalid repository/);
 await assert.rejects(loadEvents('../bad',{fetcher}),/valid GitHub/);
});

test('language accents are deterministic and valid CSS colors', async () => {
  const { languageColor } = await import('../site/github.js');
  for (const name of ['JavaScript', 'Python', 'CSS', 'Unknown language', null, 'Other']) {
    assert.match(languageColor(name), /^#[0-9a-f]{6}$/i);
    assert.equal(languageColor(name), languageColor(name));
  }
  assert.notEqual(languageColor('Python'), languageColor('JavaScript'));
  assert.notEqual(languageColor('CSS'), languageColor('Python'));
});

test('topics, top repos, health, JSON export and summary are accurate', async () => {
  const {topicCounts,topRepositories,repoInsights,exportReposJson,profileSummary,filterAdvanced,loadRateLimit}=await import('../site/github.js');
  const data=[
    {...sample[0],topics:['web','ui'],description:'A',homepage:'https://example.com',license:{spdx_id:'MIT'},open_issues_count:2,size:10},
    {...sample[1],topics:['web'],description:'',homepage:'',license:null,open_issues_count:3,size:20},
    {...sample[3],topics:['web'],description:'fork'},
  ];
  assert.deepEqual(topicCounts(data),[['web',3],['ui',1]]);
  assert.equal(topRepositories(data)[0].name,'beta');
  const h=repoInsights(data); assert.equal(h.total,2); assert.equal(h.descriptionPercent,50); assert.equal(h.openIssues,5);
  assert.equal(filterAdvanced(data,{kind:'all',topic:'ui'}).length,1);
  assert.equal(filterAdvanced(data,{kind:'all',homepage:'yes'}).length,1);
  assert.equal(filterAdvanced(data,{kind:'all',license:'no',sort:'size'})[0].name,'beta');
  const parsed=JSON.parse(exportReposJson({login:'octocat',public_repos:3,followers:1,following:2,html_url:'https://github.com/octocat'},data));
  assert.equal(parsed.repositories.length,3); assert.equal(parsed.profile.login,'octocat');
  assert.match(profileSummary({login:'octocat',public_repos:3,followers:1},data),/2 original loaded/);
  const rate=await loadRateLimit({fetcher:async()=>json({resources:{core:{limit:60,remaining:42,reset:123}}})});
  assert.deepEqual(rate,{limit:60,remaining:42,reset:123});
});

test('profile extras, trending, search, releases and language bytes use public endpoints', async () => {
  const { loadProfileExtras, loadTrending, trendingQuery, searchGitHub, loadReleases, loadLanguageBytes, formatBytes, gistTitle } = await import('../site/github.js');
  const calls = [];
  const fetcher = async url => {
    calls.push(url);
    if (url.includes('/followers')) return json([{ login: 'fan' }]);
    if (url.includes('/following')) return json([{ login: 'mentor' }]);
    if (url.includes('/orgs')) return json([{ login: 'acme' }]);
    if (url.includes('/gists')) return json([{ description: '', files: { 'a.js': {} } }]);
    if (url.includes('/starred')) return json([{ name: 'starred-repo' }]);
    if (url.includes('/search/repositories')) return json({ items: [{ full_name: 'a/b' }] });
    if (url.includes('/search/users')) return json({ items: [{ login: 'someone' }] });
    if (url.includes('/releases')) return json([{ tag_name: 'v1', published_at: '2026-01-02T00:00:00Z', html_url: 'https://github.com/octocat/beta/releases/v1' }]);
    if (url.includes('/languages')) return json({ JavaScript: 2048, CSS: 1024 });
    return json({}, 404);
  };
  const extras = await loadProfileExtras('octocat', { fetcher });
  assert.equal(extras.followers[0].login, 'fan');
  assert.equal(extras.organizations[0].login, 'acme');
  assert.equal(gistTitle(extras.gists[0]), 'a.js');
  assert.equal(extras.errors.length, 0);
  assert.match(trendingQuery(30, new Date('2026-12-31T00:00:00Z')), /created:>2026-12-01 stars:>20/);
  assert.equal(trendingQuery(999, new Date('2026-12-31T00:00:00Z')), trendingQuery(30, new Date('2026-12-31T00:00:00Z')));
  assert.equal((await loadTrending(7, { fetcher }))[0].full_name, 'a/b');
  assert.equal((await searchGitHub('hello world', 'users', { fetcher }))[0].login, 'someone');
  await assert.rejects(searchGitHub('  ', 'users', { fetcher }), /search term/);
  const releases = await loadReleases('octocat', sample, { fetcher });
  assert.ok(releases.length >= 1); assert.equal(releases[0].tag_name, 'v1'); assert.ok(releases[0].repo);
  const bytes = await loadLanguageBytes('octocat', sample, { fetcher });
  assert.equal(bytes.sampled, 3); assert.equal(bytes.languages.JavaScript, 6144);
  assert.equal(formatBytes(2048), '2.0 KB'); assert.equal(formatBytes(512), '512 B');
  assert.ok(calls.every(u => u.startsWith('https://api.github.com/')));
});
