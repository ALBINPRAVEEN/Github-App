import { DEFAULT_USER, validUsername, loadProfile, summarize, filterRepos, safeGithubUrl } from './github.js';

const $ = id => document.getElementById(id);
const number = value => Number(value || 0).toLocaleString('en-CA');
const COLORS = ['#587dee', '#55c5ad', '#e2b34e', '#ed8b8c', '#a78be1', '#8797b0'];
const PAGE_SIZE = 8;
const state = { data: null, limit: PAGE_SIZE, controller: null };
const cache = new Map();

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setText(id, value) { $(id).textContent = value; }

function theme(mode) {
  const dark = mode === 'dark';
  document.documentElement.classList.toggle('dark', dark);
  for (const [id, active] of [['light-theme', !dark], ['dark-theme', dark]]) {
    $(id).classList.toggle('active', active);
    $(id).setAttribute('aria-pressed', String(active));
  }
  try { localStorage.setItem('github-explorer-theme', mode); } catch {}
}

let savedTheme;
try { savedTheme = localStorage.getItem('github-explorer-theme'); } catch {}
theme(savedTheme === 'dark' || (!savedTheme && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light');
$('light-theme').addEventListener('click', () => theme('light'));
$('dark-theme').addEventListener('click', () => theme('dark'));

function metric(label, value, detail, icon) {
  const card = element('article', 'metric');
  const symbol = element('span', 'metric-icon', icon);
  symbol.setAttribute('aria-hidden', 'true');
  card.append(element('span', 'metric-label', label), symbol,
    element('strong', '', number(value)), element('small', '', detail));
  return card;
}

function renderProfile() {
  const { profile, repos, partial } = state.data;
  const stats = summarize(repos);
  const avatar = $('avatar');
  avatar.src = safeGithubUrl(profile.avatar_url, true) || './favicon.svg';
  avatar.alt = profile.login + ' profile picture';
  avatar.onerror = () => { avatar.onerror = null; avatar.src = './favicon.svg'; };
  setText('name', profile.name || profile.login);
  setText('handle', '@' + profile.login);
  setText('bio', profile.bio || '');
  $('bio').hidden = !profile.bio;
  const joined = new Date(profile.created_at);
  setText('joined', Number.isNaN(joined.getTime()) ? '' :
    'Joined ' + joined.toLocaleDateString('en-CA', { month: 'long', year: 'numeric' }));
  $('profile-link').href = safeGithubUrl(profile.html_url) || 'https://github.com/' + profile.login;
  setText('side-repos', number(profile.public_repos));
  setText('following', number(profile.following));
  setText('own', number(stats.original));
  $('profile').hidden = $('side-detail').hidden = false;
  setText('subtitle', 'Public profile insights · ' + profile.login);
  $('metrics').replaceChildren(
    metric('Public repos', profile.public_repos, 'All public repositories', '▤'),
    metric('Followers', profile.followers, 'Public profile', '♙'),
    metric('Total stars', stats.stars, partial ? 'Loaded original repos' : 'Original repositories', '☆'),
    metric('Total forks', stats.forks, partial ? 'Loaded original repos' : 'Original repositories', '⑂')
  );
  setText('languages-total', number(stats.original));
  let offset = 0;
  const segments = [];
  const rows = stats.languages.map(([language, count], i) => {
    const start = offset;
    offset += count / stats.original * 100;
    segments.push(COLORS[i] + ' ' + start + '% ' + offset + '%');
    const row = element('div', 'legend-row');
    const dot = element('i');
    dot.style.background = COLORS[i];
    row.append(dot, element('span', '', language), element('strong', '', number(count)));
    return row;
  });
  $('donut').style.setProperty('--gradient', segments.length ? 'conic-gradient(' + segments.join(',') + ')' : 'var(--line)');
  $('legend').replaceChildren(...(rows.length ? rows : [element('p', 'desc', 'No original public repositories.')]));
  const breakdown = [
    ['▤', 'Original projects', 'Non-fork repositories', number(stats.original)],
    ['⑂', 'Forked projects', 'Public forks', number(stats.forked)],
    ['☆', 'Stars per project', 'Average on original repos', stats.original ? (stats.stars / stats.original).toFixed(1) : '—'],
  ];
  $('activity').replaceChildren(...breakdown.map(([icon, label, detail, value]) => {
    const row = element('div', 'activity-item'), symbol = element('span', 'icon', icon), info = element('span');
    symbol.setAttribute('aria-hidden', 'true');
    info.append(element('strong', '', label), element('small', '', detail));
    row.append(symbol, info, element('b', '', value));
    return row;
  }));
  setText('scope', partial
    ? 'Showing ' + number(repos.length) + ' of ' + number(profile.public_repos) + ' public repositories (up to 1,000 loaded). Insights are based on loaded originals.'
    : 'Statistics include original public repositories only. Fork counts are shown separately.');
  renderRepos();
  $('dashboard').hidden = false;
}

function renderRepos() {
  if (!state.data) return;
  const matches = filterRepos(state.data.repos, $('repo-filter').value, $('repo-type').value, $('repo-sort').value);
  const visible = matches.slice(0, state.limit);
  const cards = visible.map(repo => {
    const url = safeGithubUrl(repo.html_url);
    const card = element(url ? 'a' : 'article', 'repo');
    if (url) { card.href = url; card.target = '_blank'; card.rel = 'noopener noreferrer'; }
    const top = element('div', 'repo-top');
    top.append(element('strong', '', repo.name), element('span', '', '↗'));
    const info = element('div', 'repo-info'), lang = element('span', 'language');
    lang.append(element('i'), document.createTextNode(repo.language || 'Unclassified'));
    const updated = new Date(repo.updated_at);
    info.append(lang, element('span', '', '☆ ' + number(repo.stargazers_count)),
      element('span', '', '⑂ ' + number(repo.forks_count)), element('span', '', Number.isNaN(updated.getTime()) ? '' : updated.toISOString().slice(0, 10)));
    const description = element('p', '', repo.description || 'No repository description');
    if (repo.description) description.title = repo.description;
    card.append(top, description, info);
    return card;
  });
  $('repos').replaceChildren(...(cards.length ? cards : [element('p', 'notice', 'No matching repositories.')]));
  setText('repo-count', 'Showing ' + number(visible.length) + ' of ' + number(matches.length) + ' repositories');
  $('show-more').hidden = visible.length >= matches.length;
}

async function search(username, { updateUrl = true, refresh = false } = {}) {
  const value = username.trim();
  state.controller?.abort();
  const controller = new AbortController();
  state.controller = controller;
  $('error').hidden = true;
  $('status').hidden = false;
  $('dashboard').hidden = $('profile').hidden = $('side-detail').hidden = true;
  state.data = null;
  $('username').value = value;
  setText('status', 'Loading ' + value + '…');
  try {
    if (!validUsername(value)) throw new Error('Enter a valid GitHub username (letters, numbers and single hyphens).');
    const key = value.toLowerCase(), cached = cache.get(key);
    const data = !refresh && cached && Date.now() - cached.time < 300000 ? cached.data
      : await loadProfile(value, { signal: controller.signal });
    if (controller.signal.aborted) return;
    cache.set(key, { data, time: Date.now() });
    if (cache.size > 10) cache.delete(cache.keys().next().value);
    state.data = data;
    state.limit = PAGE_SIZE;
    $('repo-filter').value = '';
    $('repo-type').value = 'original';
    $('repo-sort').value = 'updated';
    $('username').value = data.profile.login;
    renderProfile();
    $('status').hidden = true;
    if (updateUrl) {
      const url = new URL(location.href);
      url.searchParams.set('user', data.profile.login);
      history.replaceState(null, '', url);
    }
  } catch (error) {
    if (controller.signal.aborted) return;
    $('status').hidden = true;
    setText('error-text', error.message || 'Could not load profile. Please retry.');
    $('error').hidden = false;
    $('retry').hidden = error.status === 404 || !validUsername(value);
  }
}

$('profile-search').addEventListener('submit', event => { event.preventDefault(); search($('username').value); });
$('retry').addEventListener('click', () => search($('username').value, { refresh: true }));
for (const id of ['repo-filter', 'repo-type', 'repo-sort']) {
  $(id).addEventListener(id === 'repo-filter' ? 'input' : 'change', () => { state.limit = PAGE_SIZE; renderRepos(); });
}
$('show-more').addEventListener('click', () => { state.limit += PAGE_SIZE; renderRepos(); });

const initial = new URLSearchParams(location.search).get('user') || DEFAULT_USER;
search(initial, { updateUrl: false });
