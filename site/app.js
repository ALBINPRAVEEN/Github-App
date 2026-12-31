import { DEFAULT_USER, validUsername, loadProfile, summarize, safeGithubUrl, filterAdvanced, repoPulse, exportReposCsv, languageBreakdown, loadRepoDetail, loadEvents, languageColor, activitySeries, monthlyCreated, repoHealth } from './github.js';

const $ = id => document.getElementById(id);
const number = value => Number(value || 0).toLocaleString('en-CA');
const PAGE_SIZE = 12;
const state = { data: null, events: null, limit: PAGE_SIZE, controller: null };
const cache = new Map(), detailCache = new Map();
let detailController, compareController;
function stored(key) { try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
function store(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }
let favorites = stored('github-explorer-saved'), recent = stored('github-explorer-recent').filter(validUsername);

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function svg(tag, attrs, text) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}
function setText(id, value) { $(id).textContent = value; }
function dateOnly(value) { const d = new Date(value); return Number.isNaN(d.getTime()) ? '—' : d.toISOString().slice(0, 10); }
function action(text, fn, aria, className = 'btn') { const b = element('button', className, text); b.type = 'button'; if (aria) b.setAttribute('aria-label', aria); b.addEventListener('click', fn); return b; }
function safeLink(url, text) { const href = safeGithubUrl(url); if (!href) return element('span', '', text); const a = element('a', '', text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; }
function line(left, right) { const row = element('div', 'line'); row.append(typeof left === 'string' ? element('span', '', left) : left, element('small', '', right)); return row; }

function theme(mode, save = true) {
  const dark = mode === 'dark';
  document.documentElement.classList.toggle('dark', dark);
  $('light-theme').setAttribute('aria-pressed', String(!dark));
  $('dark-theme').setAttribute('aria-pressed', String(dark));
  document.querySelector('meta[name=theme-color]').content = dark ? '#0b0820' : '#f5f3fd';
  if (save) try { localStorage.setItem('github-explorer-theme', mode); } catch {}
}
let savedTheme;
try { savedTheme = localStorage.getItem('github-explorer-theme'); } catch {}
theme(savedTheme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'), false);
$('light-theme').addEventListener('click', () => theme('light'));
$('dark-theme').addEventListener('click', () => theme('dark'));

function view(name) {
  for (const panel of document.querySelectorAll('[data-panel]')) panel.hidden = panel.dataset.panel !== name;
  for (const tab of document.querySelectorAll('.nav [data-view]')) {
    if (tab.dataset.view === name) tab.setAttribute('aria-current', 'page'); else tab.removeAttribute('aria-current');
  }
}
for (const tab of document.querySelectorAll('[data-view]')) tab.addEventListener('click', () => view(tab.dataset.view));

function matches() {
  return filterAdvanced(state.data?.repos || [], { query: $('repo-filter').value, kind: $('repo-type').value, sort: $('repo-sort').value, language: $('language-filter').value, status: $('status-filter').value, saved: favorites, onlySaved: $('saved-filter').checked });
}
function toggleSaved(id) {
  const key = String(id);
  favorites = favorites.includes(key) ? favorites.filter(i => i !== key) : [...favorites, key];
  store('github-explorer-saved', favorites);
  renderTop(); renderRepos();
}
function repoCard(repo) {
  const card = element('article', 'card repo');
  const top = element('div', 'repo-top'), saved = favorites.includes(String(repo.id));
  top.append(action(repo.name, () => openRepo(repo), 'Explore ' + repo.name, 'repo-name'),
    action(saved ? '★' : '☆', () => toggleSaved(repo.id), (saved ? 'Unsave ' : 'Save ') + repo.name, 'save'));
  const info = element('div', 'repo-info'), lang = element('span'), dot = element('i', 'dot');
  dot.style.background = languageColor(repo.language);
  lang.append(dot, document.createTextNode(repo.language || 'Unclassified'));
  info.append(lang, element('span', '', '☆ ' + number(repo.stargazers_count)), element('span', '', '⑂ ' + number(repo.forks_count)), element('span', 'badge', repo.archived ? 'Archived' : repo.fork ? 'Fork' : 'Public'));
  const bottom = element('div', 'repo-bottom');
  bottom.append(element('span', '', 'Pushed ' + dateOnly(repo.pushed_at)), safeLink(repo.html_url, 'GitHub ↗'));
  card.append(top, element('p', '', repo.description || 'No repository description'), info, bottom);
  return card;
}
function byStars() { return filterAdvanced(state.data.repos, { sort: 'stars' }); }
function renderTop() {
  const top = byStars().slice(0, 4);
  $('top-repos').replaceChildren(...(top.length ? top.map(repoCard) : [element('p', 'muted', 'No original public repositories.')]));
}

function metric(label, value, detail, icon) {
  const card = element('article', 'card metric'), symbol = element('i', '', icon);
  symbol.setAttribute('aria-hidden', 'true');
  card.append(symbol, element('span', '', label), element('strong', '', number(value)), element('small', '', detail));
  return card;
}

function renderChart() {
  const host = $('chart');
  $('chart-key').replaceChildren();
  if (!state.events) return;
  if (state.events.error) { host.replaceChildren(element('p', 'muted', state.events.error)); return; }
  const data = activitySeries(state.events.list, Number($('range').value));
  const series = [['pushes', 'Pushes', '#8b5cf6'], ['opened', 'PRs opened', '#4f9cf9'], ['merged', 'PRs merged', '#ec6fb4']];
  const max = Math.max(4, ...data.flatMap(d => series.map(([k]) => d[k])));
  const x = i => 34 + i * (650 / (data.length - 1)), y = v => 180 - v / max * 165;
  const chart = svg('svg', { viewBox: '0 0 700 205', role: 'img', 'aria-label': 'Daily public pushes and pull requests' });
  for (const t of [0, .5, 1]) {
    const v = Math.round(max * t);
    chart.append(svg('line', { x1: 34, x2: 684, y1: y(v), y2: y(v), stroke: 'var(--line)', 'stroke-dasharray': '4 5' }), svg('text', { x: 4, y: y(v) + 4 }, v));
  }
  for (const [key, label, color] of series) {
    const points = data.map((d, i) => x(i) + ',' + y(d[key])).join(' ');
    if (key === 'pushes') chart.append(svg('polygon', { points: '34,180 ' + points + ' 684,180', fill: color, opacity: .18 }));
    chart.append(svg('polyline', { points, fill: 'none', stroke: color, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
    data.forEach((d, i) => {
      const point = svg('circle', { cx: x(i), cy: y(d[key]), r: d[key] ? 3.5 : 0, fill: color });
      point.append(svg('title', {}, d.date + ' · ' + d[key] + ' ' + label));
      chart.append(point);
    });
    const item = element('span'), dot = element('i', 'dot');
    dot.style.background = color;
    item.append(dot, element('b', '', number(data.reduce((s, d) => s + d[key], 0))), document.createTextNode(label));
    $('chart-key').append(item);
  }
  for (const i of [0, Math.floor((data.length - 1) / 2), data.length - 1]) chart.append(svg('text', { x: x(i), y: 200, 'text-anchor': i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle' }, data[i].date.slice(5)));
  host.replaceChildren(chart);
}
$('range').addEventListener('change', renderChart);

function renderEvents() {
  const { error, list = [] } = state.events;
  const labels = { PushEvent: 'Pushed', PullRequestEvent: 'Pull request', IssuesEvent: 'Issue', IssueCommentEvent: 'Issue comment', CreateEvent: 'Created', DeleteEvent: 'Deleted', WatchEvent: 'Starred', ForkEvent: 'Forked', ReleaseEvent: 'Released', PublicEvent: 'Made public' };
  const rows = list.slice(0, 12).map(e => line((labels[e.type] || 'Event') + ' · ' + (e.repo?.name || 'Repository'), dateOnly(e.created_at)));
  $('events').replaceChildren(...(rows.length ? rows : [element('p', 'muted', error || 'No recent public events returned.')]));
}

function renderHeat(repos) {
  const days = repoPulse(repos, 364);
  setText('heat-total', number(days.reduce((s, d) => s + d.count, 0)) + ' repos');
  $('heat').setAttribute('aria-label', $('heat-total').textContent + ' last pushed in the past year');
  $('heat').replaceChildren(...days.map(day => {
    const cell = element('i');
    cell.dataset.level = String(Math.min(4, day.count));
    cell.title = day.date + ' · ' + day.count + ' repos last pushed';
    cell.addEventListener('mouseenter', () => setText('heat-detail', cell.title));
    return cell;
  }));
}

function renderInsights(repos) {
  const months = monthlyCreated(repos), max = Math.max(1, ...months.map(m => m.count));
  $('growth').replaceChildren(...months.map(m => {
    const column = element('div'), bar = element('i');
    bar.style.height = m.count / max * 80 + '%';
    column.title = m.month + ': ' + m.count;
    column.append(element('span', '', String(m.count)), bar, element('span', '', new Date(m.month + '-15').toLocaleDateString('en-CA', { month: 'short', timeZone: 'UTC' })));
    return column;
  }));
  const health = repoHealth(repos);
  setText('health-note', number(health.total) + ' active original repositories checked');
  $('health').replaceChildren(...health.checks.map(check => {
    const box = element('details'), summary = element('summary', 'line'), list = element('div');
    summary.append(element('span', '', check.label), element('small', '', number(check.repos.length)));
    for (const repo of check.repos.slice(0, 20)) { list.append(safeLink(repo.html_url, repo.name), element('br')); }
    if (check.repos.length > 20) list.append('and ' + (check.repos.length - 20) + ' more');
    box.append(summary, list);
    return box;
  }));
  $('rank').replaceChildren(...byStars().slice(0, 8).map(repo => { const item = element('li'); item.append(line(safeLink(repo.html_url, repo.name), '★ ' + number(repo.stargazers_count))); return item; }));
}

function renderProfile() {
  const { profile, repos, partial } = state.data, stats = summarize(repos);
  const avatar = $('avatar');
  avatar.onerror = () => { avatar.onerror = null; avatar.src = './favicon.svg'; };
  avatar.src = safeGithubUrl(profile.avatar_url, true) || './favicon.svg';
  avatar.alt = profile.login + ' profile picture';
  setText('name', profile.name || profile.login);
  setText('handle', '@' + profile.login);
  setText('bio', profile.bio || '');
  const joined = new Date(profile.created_at);
  $('facts').replaceChildren(...[
    profile.location && '⌖ ' + profile.location,
    profile.company && '▣ ' + profile.company,
    !Number.isNaN(joined.getTime()) && '▦ Joined ' + joined.toLocaleDateString('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
  ].filter(Boolean).map(text => element('li', '', text)));
  $('profile-link').href = safeGithubUrl(profile.html_url) || 'https://github.com/' + profile.login;
  $('counts').replaceChildren(...[['Repos', profile.public_repos], ['Followers', profile.followers], ['Following', profile.following]].map(([k, v]) => { const d = element('div'); d.append(element('dt', '', k), element('dd', '', number(v))); return d; }));
  setText('hero-title', (profile.name || profile.login) + '’s GitHub Universe');
  setText('nav-count', number(profile.public_repos));
  const month = new Date().toISOString().slice(0, 7);
  const scopeNote = partial ? 'Loaded original repos' : 'Original repositories';
  $('metrics').replaceChildren(
    metric('Public repos', profile.public_repos, number(repos.filter(r => String(r.created_at).startsWith(month)).length) + ' created this month', '▤'),
    metric('Stars earned', stats.stars, scopeNote, '★'),
    metric('Followers', profile.followers, number(profile.following) + ' following', '♙'),
    metric('Total forks', stats.forks, scopeNote, '⑂'));
  let offset = 0;
  const segments = [];
  $('legend').replaceChildren(...stats.languages.map(([language, count]) => {
    const color = languageColor(language), start = offset;
    offset += count / stats.original * 100;
    segments.push(color + ' ' + start + '% ' + offset + '%');
    const row = language === 'Other' ? element('div') : action('', () => { resetFilters(); $('language-filter').value = language; renderRepos(); view('repos'); }, 'Show ' + language + ' repositories', '');
    const dot = element('i', 'dot');
    dot.style.background = color;
    row.append(dot, element('span', '', language), element('strong', '', Math.round(count / stats.original * 100) + '%'));
    return row;
  }));
  $('donut').style.setProperty('--gradient', segments.length ? 'conic-gradient(' + segments.join(',') + ')' : 'var(--line)');
  const first = stats.languages[0];
  setText('donut-value', first ? Math.round(first[1] / stats.original * 100) + '%' : '—');
  setText('donut-label', first ? first[0] : 'No languages');
  $('language-filter').replaceChildren(new Option('All languages', 'all'), ...[...new Set(repos.map(r => r.language || 'Unclassified'))].sort().map(l => new Option(l, l)));
  setText('scope', partial ? 'Showing ' + number(repos.length) + ' of ' + number(profile.public_repos) + ' public repositories (up to 1,000 loaded).' : 'Stars, forks and languages count original public repositories only.');
  resetFilters();
  renderHeat(repos); renderInsights(repos); renderTop(); renderRepos();
  $('dashboard').hidden = false;
  for (const node of document.querySelectorAll('.need-profile')) node.hidden = false;
  for (const node of document.querySelectorAll('.need-data')) node.disabled = false;
}

function resetFilters() {
  $('repo-filter').value = '';
  $('repo-type').value = 'original';
  $('repo-sort').value = 'updated';
  $('language-filter').value = 'all';
  $('status-filter').value = 'all';
  $('saved-filter').checked = false;
  state.limit = PAGE_SIZE;
}

function renderRepos() {
  if (!state.data) return;
  const results = matches(), visible = results.slice(0, state.limit);
  $('repos').replaceChildren(...(visible.length ? visible.map(repoCard) : [element('p', 'notice', 'No matching repositories.')]));
  setText('repo-count', 'Showing ' + number(visible.length) + ' of ' + number(results.length) + ' repositories');
  $('show-more').hidden = visible.length >= results.length;
}

async function search(username, { updateUrl = true, refresh = false } = {}) {
  const value = username.trim();
  state.controller?.abort(); detailController?.abort(); compareController?.abort();
  for (const dialog of document.querySelectorAll('dialog')) dialog.close();
  const controller = new AbortController();
  state.controller = controller;
  state.data = state.events = null;
  $('error').hidden = true;
  $('status').hidden = false;
  $('dashboard').hidden = true;
  for (const node of document.querySelectorAll('.need-profile')) node.hidden = true;
  for (const node of document.querySelectorAll('.need-data')) node.disabled = true;
  $('chart').replaceChildren(element('p', 'muted', 'Loading activity…'));
  $('chart-key').replaceChildren(); $('events').replaceChildren();
  $('username').value = value;
  setText('status', 'Loading ' + value + '…');
  try {
    if (!validUsername(value)) throw new Error('Enter a valid GitHub username (letters, numbers and single hyphens).');
    const key = value.toLowerCase(), cached = cache.get(key);
    const fresh = !refresh && cached && Date.now() - cached.time < 300000;
    const data = fresh ? cached.data : await loadProfile(value, { signal: controller.signal });
    if (controller.signal.aborted) return;
    if (!fresh) cache.set(key, { data, time: Date.now() });
    if (cache.size > 10) cache.delete(cache.keys().next().value);
    state.data = data;
    const login = data.profile.login;
    $('username').value = login;
    renderProfile();
    $('status').hidden = true;
    recent = [login, ...recent.filter(n => n !== login)].slice(0, 6);
    store('github-explorer-recent', recent);
    $('recent').replaceChildren(...recent.map(n => new Option(n)));
    if (updateUrl) {
      const url = new URL(location.href);
      url.searchParams.set('user', login);
      history.replaceState(null, '', url);
    }
    let events;
    try {
      const entry = cache.get(key);
      events = { list: !refresh && entry?.events || await loadEvents(login, { signal: controller.signal }) };
      if (entry) entry.events = events.list;
    } catch (error) { events = { error: error.message }; }
    if (controller.signal.aborted) return;
    state.events = events;
    renderChart(); renderEvents();
  } catch (error) {
    if (controller.signal.aborted) return;
    $('status').hidden = true;
    setText('error-text', error.message || 'Could not load profile. Please retry.');
    $('error').hidden = false;
    $('retry').hidden = error.status === 404 || !validUsername(value);
  }
}

$('profile-search').addEventListener('submit', event => { event.preventDefault(); search($('username').value); });
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); $('username').select(); }
});
$('retry').addEventListener('click', () => search($('username').value, { refresh: true }));
$('refresh-profile').addEventListener('click', () => search(state.data.profile.login, { refresh: true }));
for (const id of ['repo-filter', 'repo-type', 'repo-sort', 'language-filter', 'status-filter', 'saved-filter']) {
  $(id).addEventListener(id === 'repo-filter' ? 'input' : 'change', () => { state.limit = PAGE_SIZE; renderRepos(); });
}
$('clear-filters').addEventListener('click', () => { resetFilters(); renderRepos(); });
$('nav-saved').addEventListener('click', () => { resetFilters(); $('saved-filter').checked = true; $('repo-type').value = 'all'; renderRepos(); view('repos'); });
$('show-more').addEventListener('click', () => { state.limit += PAGE_SIZE; renderRepos(); });

async function openRepo(repo){
  const dialog=$('repo-dialog'),content=$('repo-detail');detailController?.abort();const c=new AbortController();detailController=c;
  setText('repo-title',repo.name);setText('repo-description',repo.description||'No repository description');
  const stats=element('div','');for(const [label,value] of [['Stars',number(repo.stargazers_count)],['Forks',number(repo.forks_count)],['Open issues & PRs',number(repo.open_issues_count)],['Default branch',repo.default_branch||'—']]){stats.append(line(label,String(value)));}
  const links=element('div','filters');links.append(safeLink(repo.html_url,'Open repository ↗'),safeLink(repo.html_url+'/issues','Issues ↗'),safeLink(repo.html_url+'/pulls','Pull requests ↗'));
  const body=element('div','detail-body');body.append(element('p','muted','Loading languages, commits and releases…'));
  content.replaceChildren(stats,links,body);if(!dialog.open)dialog.showModal();
  try{
    const key=state.data.profile.login+'/'+repo.name,cached=detailCache.get(key);
    const data=cached&&Date.now()-cached.time<300000?cached.data:await loadRepoDetail(state.data.profile.login,repo.name,{signal:c.signal});
    if(c.signal.aborted)return;detailCache.set(key,{data,time:Date.now()});if(detailCache.size>10)detailCache.delete(detailCache.keys().next().value);
    body.replaceChildren();
    const lang=element('section','detail-section');lang.append(element('h3','','Code language breakdown'));
    const ranked=languageBreakdown(data.languages);if(!ranked.length)lang.append(element('p','muted','No language data available.'));
    for(const entry of ranked.slice(0,12))lang.append(line(entry.name,entry.percent.toFixed(1)+'%'));
    body.append(lang);
    const commits=element('section','detail-section');commits.append(element('h3','','Latest commits'));
    for(const x of (Array.isArray(data.commits)?data.commits:[])){const row=element('div','line');const label=String(x.commit?.message||'Commit').split('\n')[0];row.append(safeLink(x.html_url,label),element('small','',dateOnly(x.commit?.author?.date)+' · '+String(x.sha||'').slice(0,7)));commits.append(row);}
    if(!data.commits?.length)commits.append(element('p','muted','No recent commits returned.'));body.append(commits);
    const releases=element('section','detail-section');releases.append(element('h3','','Recent releases'));
    for(const x of (Array.isArray(data.releases)?data.releases:[])){const row=element('div','line');row.append(safeLink(x.html_url,x.name||x.tag_name||'Release'),element('small','',dateOnly(x.published_at)));releases.append(row);}
    if(!data.releases?.length)releases.append(element('p','muted','No public releases returned.'));body.append(releases);
    if(data.errors.length)body.append(element('p','muted','Some sections are unavailable: '+data.errors.map(r=>r.name).join(', ')+'.'));
  }catch(error){if(!c.signal.aborted)body.replaceChildren(element('p','muted',error.message));}
}
for (const button of document.querySelectorAll('[data-close]')) button.addEventListener('click', () => button.closest('dialog').close());
$('repo-dialog').addEventListener('close', () => detailController?.abort());
$('compare-dialog').addEventListener('close', () => compareController?.abort());
$('compare-open').addEventListener('click', () => { $('compare-content').replaceChildren(); $('compare-user').value = ''; $('compare-dialog').showModal(); });
$('compare-form').addEventListener('submit', async event => {
  event.preventDefault();
  const username = $('compare-user').value.trim(), content = $('compare-content');
  compareController?.abort();
  const c = new AbortController(); compareController = c;
  content.replaceChildren(element('p', 'muted', 'Loading comparison…'));
  try {
    const cached = cache.get(username.toLowerCase());
    const other = cached && Date.now() - cached.time < 300000 ? cached.data : await loadProfile(username, { signal: c.signal });
    if (c.signal.aborted) return;
    const both = [state.data, other], stats = both.map(d => summarize(d.repos));
    const row = (a, label, b) => { const node = element('div', 'compare-row'); node.append(a, element('span', 'muted', label), b); return node; };
    const person = d => { const box = element('div'), img = element('img'); img.src = safeGithubUrl(d.profile.avatar_url, true) || './favicon.svg'; img.alt = ''; img.referrerPolicy = 'no-referrer'; box.append(img, element('br'), element('strong', '', d.profile.login)); return box; };
    content.replaceChildren(row(person(both[0]), 'vs', person(both[1])), ...[
      ['Followers', ...both.map(d => d.profile.followers)], ['Public repos', ...both.map(d => d.profile.public_repos)],
      ['Original repos', ...stats.map(s => s.original)], ['Stars earned', ...stats.map(s => s.stars)], ['Forks received', ...stats.map(s => s.forks)],
    ].map(([label, a, b]) => row(element('strong', '', number(a)), label, element('strong', '', number(b)))));
  } catch (error) { if (!c.signal.aborted) content.replaceChildren(element('p', 'muted', error.message)); }
});
$('copy-profile').addEventListener('click', async () => {
  try {
    const url = new URL(location.href);
    url.searchParams.set('user', state.data.profile.login);
    await navigator.clipboard.writeText(url.href);
    setText('copy-profile', 'Copied!');
  } catch { setText('copy-profile', 'Copy unavailable'); }
  setTimeout(() => setText('copy-profile', 'Copy link'), 2000);
});
function download(extension, type, content) {
  const url = URL.createObjectURL(new Blob([content], { type })), link = element('a');
  link.href = url; link.download = state.data.profile.login + '-repositories.' + extension; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('export-open').addEventListener('click', () => $('export-dialog').showModal());
$('export-csv').addEventListener('click', () => download('csv', 'text/csv;charset=utf-8', exportReposCsv(matches())));
$('export-json').addEventListener('click', () => download('json', 'application/json', JSON.stringify(matches().map(r => ({ name: r.name, description: r.description, language: r.language, stars: r.stargazers_count, forks: r.forks_count, archived: r.archived, pushed_at: r.pushed_at, url: safeGithubUrl(r.html_url) })), null, 2)));
$('export-pdf').addEventListener('click', () => { $('export-dialog').close(); window.print(); });

$('recent').replaceChildren(...recent.map(n => new Option(n)));
search(new URLSearchParams(location.search).get('user') || DEFAULT_USER, { updateUrl: false });
