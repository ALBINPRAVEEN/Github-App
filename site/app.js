import { DEFAULT_USER, validUsername, loadProfile, summarize, filterRepos, safeGithubUrl, filterAdvanced, repoPulse, exportReposCsv, languageBreakdown, loadRepoDetail, loadEvents, languageColor, topicCounts, topRepositories, repoInsights, exportReposJson, profileSummary, loadRateLimit, loadProfileExtras, loadTrending, searchGitHub, loadReleases, loadLanguageBytes, formatBytes, gistTitle } from './github.js';

const $ = id => document.getElementById(id);
const number = value => Number(value || 0).toLocaleString('en-CA');
const PAGE_SIZE = 8;
const state = { data: null, limit: PAGE_SIZE, controller: null, extras: null, peopleKind: 'followers', peopleLimit: 24, starredLimit: 12 };
const cache = new Map(), detailCache = new Map();
let detailController, eventController, compareController, extrasController, trendingController, globalController;
let favorites=[];
try { favorites=JSON.parse(localStorage.getItem('github-explorer-saved')||'[]'); if(!Array.isArray(favorites)) favorites=[]; }catch{}
function toggleSaved(id){const key=String(id);favorites=favorites.includes(key)?favorites.filter(i=>i!==key):[...favorites,key];try{localStorage.setItem('github-explorer-saved',JSON.stringify(favorites));}catch{}renderRepos();}
function matches(){return filterAdvanced(state.data?.repos||[],{query:$('repo-filter').value,kind:$('repo-type').value,sort:$('repo-sort').value,language:$('language-filter').value,status:$('status-filter').value,saved:favorites,onlySaved:$('saved-filter').checked,topic:$('topic-filter').value,homepage:$('homepage-filter').value,license:$('license-filter').value});}
function dateOnly(value){const d=new Date(value);return Number.isNaN(d.getTime())?'—':d.toISOString().slice(0,10);}
function action(text,fn,aria){const b=element('button','small-button',text);b.type='button';if(aria)b.setAttribute('aria-label',aria);b.addEventListener('click',fn);return b;}
function safeLink(url,text){const href=safeGithubUrl(url);if(!href)return element('span','',text);const a=element('a','detail-link',text);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;}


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
theme(savedTheme === 'light' ? 'light' : 'dark');
$('light-theme').addEventListener('click', () => theme('light'));
$('dark-theme').addEventListener('click', () => theme('dark'));

function metric(label, value, detail, icon, tone) {
  const card = element('article', 'metric');
  card.dataset.tone = tone;
  const symbol = element('span', 'metric-icon', icon);
  symbol.setAttribute('aria-hidden', 'true');
  card.append(element('span', 'metric-label', label), symbol,
    element('strong', '', number(value)), element('small', '', detail));
  return card;
}


let recent=[]; try{recent=JSON.parse(localStorage.getItem('github-explorer-recent')||'[]');if(!Array.isArray(recent))recent=[];}catch{}
function renderRecent(){
  const box=$('recent-profiles'); box.hidden=!recent.length;
  box.replaceChildren(...recent.slice(0,5).map(login=>{const b=action(login,()=>search(login),'Open '+login);b.className='small-button';return b;}));
}
function rememberRecent(login){
  recent=[login,...recent.filter(x=>x.toLowerCase()!==login.toLowerCase())].slice(0,5);
  try{localStorage.setItem('github-explorer-recent',JSON.stringify(recent));}catch{}
  renderRecent();
}
renderRecent();
function renderExtras(repos){
  const top=topRepositories(repos);
  $('top-repos').replaceChildren(...(top.length?top.map((repo,i)=>{
    const row=element('div','event-row');const symbol=element('span','event-icon',String(i+1));symbol.dataset.tone=['amber','mint','violet','blue','rose'][i%5];
    const left=element('div');const name=action(repo.name,()=>openRepo(repo),'Explore '+repo.name);name.className='repo-name';
    left.append(name,element('small','',(repo.language||'Unclassified')+' · pushed '+dateOnly(repo.pushed_at)));
    row.append(symbol,left,element('span','','☆ '+number(repo.stargazers_count)+' · ⑂ '+number(repo.forks_count)));return row;
  }):[element('p','desc','No original repositories loaded.')]));
  const topics=topicCounts(repos.filter(r=>!r.fork),16);
  $('topics').replaceChildren(...(topics.length?topics.map(([topic,count])=>{
    const b=action(topic+' · '+count,()=>{resetFilters();$('topic-filter').value=topic;renderRepos();$('repository-section').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});},'Filter by topic '+topic);
    return b;
  }):[element('p','desc','No topics on loaded original repositories.')]));
  const h=repoInsights(repos);
  const rows=[['✓','Descriptions',h.withDescription+' of '+h.total+' originals',h.descriptionPercent+'%','mint'],
    ['⚖','Licenses',h.withLicense+' of '+h.total+' originals',h.licensePercent+'%','blue'],
    ['⌂','Homepages',h.withHomepage+' of '+h.total+' originals',h.homepagePercent+'%','violet'],
    ['#','Topics',h.withTopics+' of '+h.total+' originals',h.topicsPercent+'%','amber'],
    ['!','Open issues & PRs','Across loaded originals',number(h.openIssues),'rose']];
  $('health').replaceChildren(...rows.map(([icon,label,detail,value,tone])=>{
    const row=element('div','activity-item');row.dataset.tone=tone;const symbol=element('span','icon',icon);symbol.setAttribute('aria-hidden','true');
    const info=element('span');info.append(element('strong','',label),element('small','',detail));row.append(symbol,info,element('b','',value));return row;
  }));
  const allTopics=topicCounts(repos,100).map(([t])=>t).sort();
  $('topic-filter').replaceChildren(new Option('All topics','all'),...allTopics.map(t=>new Option(t,t)));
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
    'Joined ' + joined.toLocaleDateString('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' }));
  $('profile-link').href = safeGithubUrl(profile.html_url) || 'https://github.com/' + profile.login;
  setText('side-repos', number(profile.public_repos));
  setText('following', number(profile.following));
  setText('own', number(stats.original));
  $('profile').hidden = $('section-nav').hidden = $('side-detail').hidden = $('profile-tools').hidden = false;
  setText('banner-name', profile.name || profile.login);
  setText('banner-text', '@'+profile.login+' · '+(profile.location||'GitHub developer')+' · '+number(profile.public_repos)+' public repositories');
  const languages=[...new Set(repos.map(r=>r.language||'Unclassified'))].sort();
  $('language-filter').replaceChildren(new Option('All languages','all'),...languages.map(l=>new Option(l,l)));
  renderPulse(repos);
  renderExtras(repos);
  renderProfileChrome();
  setText('subtitle', 'Public profile insights · ' + profile.login);
  $('metrics').replaceChildren(
    metric('Public repos', profile.public_repos, 'All public repositories', '▤', 'blue'),
    metric('Followers', profile.followers, 'Public profile', '♙', 'mint'),
    metric('Total stars', stats.stars, partial ? 'Loaded original repos' : 'Original repositories', '☆', 'amber'),
    metric('Total forks', stats.forks, partial ? 'Loaded original repos' : 'Original repositories', '⑂', 'violet')
  );
  setText('languages-total', number(stats.original));
  let offset = 0;
  const segments = [];
  const rows = stats.languages.map(([language, count]) => {
    const start = offset;
    offset += count / stats.original * 100;
    const color = languageColor(language);
    segments.push(color + ' ' + start + '% ' + offset + '%');
    const row = element(language === 'Other' ? 'div' : 'button', 'legend-row');
    if (language !== 'Other') {
      row.type = 'button';
      row.dataset.language = language;
      row.setAttribute('aria-pressed', 'false');
      row.title = 'Filter repositories by ' + language;
      row.addEventListener('click', () => {
        const selected = $('language-filter').value === language;
        resetFilters();
        if (!selected) $('language-filter').value = language;
        renderRepos();
        $('repository-section').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      });
    }
    const dot = element('i');
    dot.style.background = color;
    const share = Math.round(count / stats.original * 100);
    row.append(dot, element('span', '', language), element('strong', '', number(count) + ' · ' + share + '%'));
    return row;
  });
  $('donut').style.setProperty('--gradient', segments.length ? 'conic-gradient(' + segments.join(',') + ')' : 'var(--line)');
  $('legend').replaceChildren(...(rows.length ? rows : [element('p', 'desc', 'No original public repositories.')]));
  const breakdown = [
    ['▤', 'Original projects', 'Non-fork repositories', number(stats.original)],
    ['⑂', 'Forked projects', 'Public forks', number(stats.forked)],
    ['☆', 'Stars per project', 'Average on original repos', stats.original ? (stats.stars / stats.original).toFixed(1) : '—'],
  ];
  $('activity').replaceChildren(...breakdown.map(([icon, label, detail, value], index) => {
    const row = element('div', 'activity-item'), symbol = element('span', 'icon', icon), info = element('span');
    row.dataset.tone = ['mint', 'violet', 'amber'][index];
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

function resetFilters() {
  $('repo-filter').value = '';
  $('repo-type').value = 'original';
  $('repo-sort').value = 'updated';
  $('language-filter').value = 'all';
  $('status-filter').value = 'all';
  $('saved-filter').checked = false;
  $('topic-filter').value = 'all';
  $('homepage-filter').value = 'all';
  $('license-filter').value = 'all';
  state.limit = PAGE_SIZE;
}

function renderRepos() {
  if (!state.data) return;
  const results = matches();
  for (const row of $('legend').querySelectorAll('button[data-language]')) {
    row.setAttribute('aria-pressed', String(row.dataset.language === $('language-filter').value && $('repo-type').value === 'original'));
  }
  $('clear-filters').disabled = !$('repo-filter').value && $('repo-type').value === 'original' &&
    $('repo-sort').value === 'updated' && $('language-filter').value === 'all' &&
    $('status-filter').value === 'all' && !$('saved-filter').checked &&
    $('topic-filter').value === 'all' && $('homepage-filter').value === 'all' && $('license-filter').value === 'all';
  const visible = results.slice(0, state.limit);
  const cards = visible.map(repo => {
    const card = element('article','repo');
    card.style.setProperty('--lang-color', languageColor(repo.language));
    const top=element('div','repo-top');const heading=element('button','repo-name',repo.name);heading.type='button';heading.setAttribute('aria-label','Explore '+repo.name);heading.addEventListener('click',()=>openRepo(repo));
    const bookmark=action(favorites.includes(String(repo.id))?'★':'☆',()=>toggleSaved(repo.id),(favorites.includes(String(repo.id))?'Unsave ':'Save ')+repo.name);
    bookmark.className='save-button'+(favorites.includes(String(repo.id))?' saved':'');top.append(heading,bookmark);
    const badges=element('div','repo-badges');badges.append(element('span','repo-badge'+(repo.fork?' fork':''),repo.fork?'Fork':'Original'));if(repo.archived)badges.append(element('span','repo-badge archived','Archived'));if(repo.license?.spdx_id&&repo.license.spdx_id!=='NOASSERTION')badges.append(element('span','repo-badge license',repo.license.spdx_id));
    const info=element('div','repo-info'),lang=element('span','language');lang.append(element('i'),document.createTextNode(repo.language||'Unclassified'));info.append(lang,element('span','','☆ '+number(repo.stargazers_count)),element('span','','⑂ '+number(repo.forks_count)),element('span','',''+number(repo.open_issues_count)+' open'));
    const description=element('p','',repo.description||'No repository description');if(repo.description)description.title=repo.description;
    const bottom=element('div','repo-bottom');bottom.append(element('span','','Pushed '+dateOnly(repo.pushed_at)),action('Insights →',()=>openRepo(repo),'Repository insights for '+repo.name),safeLink(repo.html_url,'GitHub ↗'));
    card.append(top,badges,description,info,bottom);
    return card;
  });
  $('repos').replaceChildren(...(cards.length ? cards : [element('p', 'notice', 'No matching repositories.')]));
  setText('repo-count', 'Showing ' + number(visible.length) + ' of ' + number(results.length) + ' repositories');
  $('show-more').hidden = visible.length >= results.length;
}

async function search(username, { updateUrl = true, refresh = false } = {}) {
  const value = username.trim();
  state.controller?.abort(); detailController?.abort(); eventController?.abort(); compareController?.abort(); extrasController?.abort(); globalController?.abort();
  $('repo-dialog').close(); $('compare-dialog').close();
  $('events').replaceChildren(); $('load-events').disabled=false;
  const controller = new AbortController();
  state.controller = controller;
  $('error').hidden = true;
  $('status').hidden = false;
  $('dashboard').hidden = $('profile').hidden = $('section-nav').hidden = $('side-detail').hidden = $('profile-tools').hidden = true; $('rail').hidden = true; $('side-orgs-panel').hidden = $('highlights-panel').hidden = true; state.extras = null;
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
    rememberRecent(data.profile.login);
    resetFilters();
    $('username').value = data.profile.login;
    renderProfile();
    $('status').hidden = true;
    loadExtras(data.profile.login); loadTrendingPanel(); loadReleasesPanel();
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
for (const id of ['repo-filter', 'repo-type', 'repo-sort','language-filter','status-filter','saved-filter','topic-filter','homepage-filter','license-filter']) {
  $(id).addEventListener(id === 'repo-filter' ? 'input' : 'change', () => { state.limit = PAGE_SIZE; renderRepos(); });
}
$('clear-filters').addEventListener('click', () => { resetFilters(); renderRepos(); });
$('show-more').addEventListener('click', () => { state.limit += PAGE_SIZE; renderRepos(); });

function renderPulse(repos){
  const pulse=repoPulse(repos);setText('pulse-total',number(pulse.reduce((s,x)=>s+x.count,0)));
  setText('pulse-detail', 'Select a day to see its details');
  $('pulse').replaceChildren(...pulse.map((day, index) => {
    const el = element('button', 'pulse-cell');
    el.type = 'button';
    el.tabIndex = index === pulse.length - 1 ? 0 : -1;
    el.dataset.level = String(Math.min(4, day.count));
    el.title = day.date + ' · ' + day.count + ' repos last pushed';
    el.setAttribute('aria-label', el.title);
    const describe = () => setText('pulse-detail', el.title);
    const select = () => {
      for (const cell of $('pulse').children) cell.tabIndex = cell === el ? 0 : -1;
      describe();
    };
    el.addEventListener('click', select);
    el.addEventListener('focus', select);
    el.addEventListener('keydown', event => {
      const step = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 })[event.key];
      if (!step) return;
      event.preventDefault();
      $('pulse').children[(index + step + pulse.length) % pulse.length].focus();
    });
    el.addEventListener('mouseenter', describe);
    return el;
  }));
}
function eventStyle(type) {
  return ({
    PushEvent: ['↑', 'mint'], PullRequestEvent: ['⑂', 'violet'], IssuesEvent: ['!', 'rose'],
    IssueCommentEvent: ['…', 'rose'], CreateEvent: ['+', 'mint'], DeleteEvent: ['−', 'rose'],
    WatchEvent: ['☆', 'amber'], ForkEvent: ['⑂', 'violet'], ReleaseEvent: ['◇', 'blue']
  })[type] || ['•', 'blue'];
}
function eventLabel(type){
  return ({PushEvent:'Pushed to repository',PullRequestEvent:'Pull request',IssuesEvent:'Issue',IssueCommentEvent:'Issue comment',CreateEvent:'Created',DeleteEvent:'Deleted',WatchEvent:'Starred',ForkEvent:'Forked',ReleaseEvent:'Released',PublicEvent:'Made public'})[type]||'Public event';
}
let loadedEvents=[], eventLimit=15;
function renderEvents(){
  const kind=$('event-filter').value;
  const filtered=kind==='all'?loadedEvents:loadedEvents.filter(e=>e.type===kind);
  const rows=filtered.slice(0,eventLimit).map(e=>{const row=element('div','event-row');const left=element('div');const [glyph,tone]=eventStyle(e.type);const symbol=element('span','event-icon',glyph);symbol.dataset.tone=tone;symbol.setAttribute('aria-hidden','true');left.append(element('strong','',eventLabel(e.type)),element('small','',e.repo?.name||'Repository'));row.append(symbol,left,element('span','',dateOnly(e.created_at)));return row;});
  $('events').replaceChildren(...(rows.length?rows:[element('p','desc','No public events of this type returned.')]));
  if(filtered.length>eventLimit)$('events').append(element('p','desc','Showing '+Math.min(eventLimit,filtered.length)+' of '+filtered.length+' events.'));
  $('events-more').hidden=filtered.length<=eventLimit;
}
$('event-filter').addEventListener('change',()=>{eventLimit=15;renderEvents();});
$('events-more').addEventListener('click',()=>{eventLimit+=15;renderEvents();});
$('load-events').addEventListener('click',async()=>{
  if(!state.data)return;eventController?.abort();const c=new AbortController();eventController=c;
  $('load-events').disabled=true;$('events').replaceChildren(element('p','desc','Loading public events…'));
  try{loadedEvents=await loadEvents(state.data.profile.login,{signal:c.signal});if(c.signal.aborted)return;
    eventLimit=15;
    const types=[...new Set(loadedEvents.map(e=>e.type))].sort();
    $('event-filter').replaceChildren(new Option('All activity','all'),...types.map(t=>new Option(eventLabel(t),t)));
    renderEvents();
  }catch(error){if(!c.signal.aborted)$('events').replaceChildren(element('p','desc',error.message));}finally{if(!c.signal.aborted)$('load-events').disabled=false;}
});
async function openRepo(repo){
  const dialog=$('repo-dialog'),content=$('repo-detail-content');detailController?.abort();const c=new AbortController();detailController=c;
  setText('repo-title',repo.name);setText('repo-description',repo.description||'No repository description');
  const stats=element('div','detail-stats');for(const [label,value] of [['Stars',number(repo.stargazers_count)],['Forks',number(repo.forks_count)],['Open issues & PRs',number(repo.open_issues_count)],['Default branch',repo.default_branch||'—'],['Watchers',number(repo.watchers_count)],['Size',repo.size?number(repo.size)+' KB':'—'],['Created',dateOnly(repo.created_at)]]){const m=element('div','');m.append(element('small','',label),element('strong','',value));stats.append(m);}
  const links=element('div','dialog-links');links.append(safeLink(repo.html_url,'Open repository ↗'),safeLink(repo.html_url+'/issues','Issues ↗'),safeLink(repo.html_url+'/pulls','Pull requests ↗'));
  if(repo.homepage&&/^https:\/\//.test(repo.homepage)){const h=element('a','detail-link','Homepage ↗');h.href=repo.homepage;h.target='_blank';h.rel='noopener noreferrer';links.append(h);}
  if(Array.isArray(repo.topics)&&repo.topics.length)links.append(element('span','desc','Topics: '+repo.topics.join(', ')));
  const clone=action('Copy clone URL',async()=>{try{await navigator.clipboard.writeText('https://github.com/'+state.data.profile.login+'/'+repo.name+'.git');clone.textContent='Copied!';}catch{clone.textContent='Copy unavailable';}});links.append(clone);
  const body=element('div','detail-body');body.append(element('p','desc','Loading languages, commits and releases…'));
  content.replaceChildren(stats,links,body);if(!dialog.open)dialog.showModal();
  try{
    const key=state.data.profile.login+'/'+repo.name,cached=detailCache.get(key);
    const data=cached&&Date.now()-cached.time<300000?cached.data:await loadRepoDetail(state.data.profile.login,repo.name,{signal:c.signal});
    if(c.signal.aborted)return;detailCache.set(key,{data,time:Date.now()});if(detailCache.size>10)detailCache.delete(detailCache.keys().next().value);
    body.replaceChildren();
    const lang=element('section','detail-section');lang.append(element('h3','','Code language breakdown'));
    const ranked=languageBreakdown(data.languages);if(!ranked.length)lang.append(element('p','desc','No language data available.'));
    for(const entry of ranked.slice(0,12)){const row=element('div','detail-language');const text=element('div','');text.append(element('span','',entry.name),element('strong','',entry.percent.toFixed(1)+'%'));const bar=element('div','detail-bar');const fill=element('span');fill.style.width=entry.percent+'%';fill.style.setProperty('--lang-color',languageColor(entry.name));bar.append(fill);row.append(text,bar);lang.append(row);}
    body.append(lang);
    const commits=element('section','detail-section');commits.append(element('h3','','Latest commits'));
    for(const x of (Array.isArray(data.commits)?data.commits:[])){const row=element('div','detail-row');const label=String(x.commit?.message||'Commit').split('\n')[0];row.append(safeLink(x.html_url,label),element('small','',dateOnly(x.commit?.author?.date)+' · '+String(x.sha||'').slice(0,7)));commits.append(row);}
    if(!data.commits?.length)commits.append(element('p','desc','No recent commits returned.'));body.append(commits);
    const releases=element('section','detail-section');releases.append(element('h3','','Recent releases'));
    for(const x of (Array.isArray(data.releases)?data.releases:[])){const row=element('div','detail-row');row.append(safeLink(x.html_url,x.name||x.tag_name||'Release'),element('small','',dateOnly(x.published_at)));releases.append(row);}
    if(!data.releases?.length)releases.append(element('p','desc','No public releases returned.'));body.append(releases);
    const contributors=element('section','detail-section');contributors.append(element('h3','','Top contributors'));
    for(const x of (Array.isArray(data.contributors)?data.contributors:[])){const row=element('div','detail-row');row.append(safeLink(x.html_url,x.login||'Contributor'),element('small','',number(x.contributions)+' contributions'));contributors.append(row);}
    if(!data.contributors?.length)contributors.append(element('p','desc','No contributor data returned.'));body.append(contributors);
    if(data.errors.length)body.append(element('p','desc','Some sections are unavailable: '+data.errors.map(r=>r.name).join(', ')+'.'));
  }catch(error){if(!c.signal.aborted)body.replaceChildren(element('p','desc',error.message));}
}
$('repo-close').addEventListener('click',()=>$('repo-dialog').close());$('repo-dialog').addEventListener('close',()=>detailController?.abort());
$('compare-open').addEventListener('click',()=>{$('compare-content').replaceChildren();$('compare-user').value='';$('compare-dialog').showModal();});
$('compare-close').addEventListener('click',()=>$('compare-dialog').close());$('compare-dialog').addEventListener('close',()=>compareController?.abort());
$('compare-form').addEventListener('submit',async e=>{
  e.preventDefault();const username=$('compare-user').value.trim();const content=$('compare-content');compareController?.abort();const c=new AbortController();compareController=c;content.replaceChildren(element('p','desc','Loading comparison…'));
  try{
    const cached=cache.get(username.toLowerCase()),other=cached&&Date.now()-cached.time<300000?cached.data:await loadProfile(username,{signal:c.signal});if(c.signal.aborted)return;
    const current=state.data;const stats=[summarize(current.repos),summarize(other.repos)];
    const grid=element('div','compare-grid');
    for(const data of [current,other]){const card=element('div','compare-person');const img=element('img');img.src=safeGithubUrl(data.profile.avatar_url,true)||'./favicon.svg';img.alt='';img.referrerPolicy='no-referrer';card.append(img,element('strong','',data.profile.login));grid.append(card);}
    for(const [label,v1,v2] of [['Followers',current.profile.followers,other.profile.followers],['Public repos',current.profile.public_repos,other.profile.public_repos],['Original repos loaded',stats[0].original,stats[1].original],['Stars on loaded originals',stats[0].stars,stats[1].stars],['Forks of loaded originals',stats[0].forks,stats[1].forks],['Open issues & PRs (originals)',repoInsights(current.repos).openIssues,repoInsights(other.repos).openIssues],['Top language',stats[0].languages[0]?.[0]||'—',stats[1].languages[0]?.[0]||'—']]){
      const line=element('div','compare-row');line.append(element('strong','',number(v1)),element('span','',label),element('strong','',number(v2)));
      const max=Math.max(Number(v1)||0,Number(v2)||0);
      if(max>0){const bars=element('div','compare-bars');
        for(const v of [v1,v2]){const track=element('div','compare-track');const fill=element('span');fill.style.width=((Number(v)||0)/max*100)+'%';track.append(fill);bars.append(track);}
        line.append(bars);}
      grid.append(line);
    }
    content.replaceChildren(grid,element('p','desc','Public data only. Repository insights reflect the loaded portion of each account.'));
  }catch(error){if(!c.signal.aborted)content.replaceChildren(element('p','desc',error.message));}
});
$('copy-profile').addEventListener('click',async()=>{
 try{const url=new URL(location.href);url.searchParams.set('user',state.data.profile.login);url.hash='';await navigator.clipboard.writeText(url.href);setText('copy-profile','Copied!');setTimeout(()=>setText('copy-profile','Copy profile link'),2000);}catch{setText('copy-profile','Copy unavailable');}
});
$('refresh-profile').addEventListener('click',()=>search($('username').value,{refresh:true}));
$('export-repos').addEventListener('click',()=>{
 if(!state.data)return;const url=URL.createObjectURL(new Blob([exportReposCsv(matches())],{type:'text/csv;charset=utf-8'}));const link=element('a');link.href=url;link.download=state.data.profile.login+'-repositories.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});

function download(name, content, type){const url=URL.createObjectURL(new Blob([content],{type}));const link=element('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('export-json').addEventListener('click',()=>{if(state.data)download(state.data.profile.login+'-repositories.json',exportReposJson(state.data.profile,matches()),'application/json;charset=utf-8');});
$('copy-summary').addEventListener('click',async()=>{
  if(!state.data)return;
  try{await navigator.clipboard.writeText(profileSummary(state.data.profile,state.data.repos));setText('copy-summary','Copied!');}
  catch{setText('copy-summary','Copy unavailable');}
  setTimeout(()=>setText('copy-summary','Copy summary'),2000);
});
$('rate-limit').addEventListener('click',async()=>{
  setText('rate-result','Checking…');
  try{const r=await loadRateLimit();setText('rate-result',number(r.remaining)+' / '+number(r.limit)+' left, resets '+new Date(r.reset*1000).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}));}
  catch(error){setText('rate-result',error.message);}
});
document.addEventListener('keydown',event=>{
  const tag=document.activeElement?.tagName;
  if(event.key==='/'&&tag!=='INPUT'&&tag!=='SELECT'&&tag!=='TEXTAREA'){event.preventDefault();$('username').focus();$('username').select();}
  if((event.key==='t'||event.key==='T')&&tag!=='INPUT'&&tag!=='SELECT'&&tag!=='TEXTAREA')theme(document.documentElement.classList.contains('dark')?'light':'dark');
});
if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});

// --- Premium layout: profile chrome, extras, share card, saved views ---
function greetingFor(date = new Date()) {
  const h = date.getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}
function metaRow(icon, text, href) {
  const row = element('div', 'meta-row');
  row.append(element('span', 'meta-icon', icon));
  if (href) { const a = element('a', '', text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; row.append(a); }
  else row.append(element('span', '', text));
  return row;
}
function renderProfileChrome() {
  const { profile, repos } = state.data;
  const stats = summarize(repos);
  const first = String(profile.name || profile.login).split(' ')[0];
  setText('greeting', greetingFor() + ', ' + first);
  $('hireable-dot').hidden = !profile.hireable;
  const meta = [];
  if (profile.company) meta.push(metaRow('▦', profile.company));
  if (profile.location) meta.push(metaRow('◎', profile.location));
  if (profile.blog && /^https:\/\//.test(profile.blog)) meta.push(metaRow('⌁', profile.blog.replace(/^https:\/\//, ''), profile.blog));
  if (profile.twitter_username) meta.push(metaRow('𝕏', '@' + profile.twitter_username, 'https://x.com/' + encodeURIComponent(profile.twitter_username)));
  if (profile.type && profile.type !== 'User') meta.push(metaRow('◈', profile.type));
  $('profile-meta').replaceChildren(...meta);
  $('followers-count').querySelector('strong').textContent = number(profile.followers);
  $('following-count').querySelector('strong').textContent = number(profile.following);
  setText('gists-count', number(profile.public_gists));
  setText('tab-repos', number(profile.public_repos));
  setText('tab-gists', number(profile.public_gists));
  setText('tab-followers', number(profile.followers));
  // Share card
  $('rail').hidden = false;
  const shareAvatar = $('share-avatar');
  shareAvatar.src = safeGithubUrl(profile.avatar_url, true) || './favicon.svg';
  shareAvatar.alt = '';
  shareAvatar.onerror = () => { shareAvatar.onerror = null; shareAvatar.src = './favicon.svg'; };
  setText('share-name', profile.name || profile.login);
  setText('share-handle', '@' + profile.login + (profile.location ? ' · ' + profile.location : ''));
  setText('share-url', 'github.com/' + profile.login);
  setText('share-followers', number(profile.followers));
  setText('share-following', number(profile.following));
  setText('share-stars', number(stats.stars));
  setText('share-repos', number(profile.public_repos));
  // Highlights derived from public data (no invented awards)
  const years = Math.max(0, Math.floor((Date.now() - new Date(profile.created_at)) / 31557600000));
  const langs = new Set(repos.filter(r => !r.fork).map(r => r.language).filter(Boolean)).size;
  const badges = [
    ['☆', number(stats.stars) + ' stars'], ['▤', number(stats.original) + ' originals'],
    ['♙', number(profile.followers) + ' followers'], ['◷', years + (years === 1 ? ' year' : ' years') + ' on GitHub'],
    ['</>', langs + ' languages'], ['⑂', number(stats.forks) + ' forks received'],
  ];
  $('highlights').replaceChildren(...badges.map(([icon, label]) => {
    const b = element('span', 'highlight-badge'); b.append(element('i', '', icon), document.createTextNode(label)); return b;
  }));
  $('highlights-panel').hidden = false;
}
function personRow(person) {
  const row = element('div', 'person-row');
  const img = element('img', 'person-avatar'); img.src = safeGithubUrl(person.avatar_url, true) || './favicon.svg';
  img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
  img.onerror = () => { img.onerror = null; img.src = './favicon.svg'; };
  const info = element('div', 'person-info');
  const name = action(person.login, () => search(person.login), 'Explore ' + person.login);
  name.className = 'repo-name person-name';
  info.append(name, element('small', '', person.type === 'Organization' ? 'Organization' : 'GitHub user'));
  const explore = action('Explore', () => search(person.login), 'Explore ' + person.login);
  row.append(img, info, explore);
  return row;
}
function renderPeople() {
  const list = state.extras?.[state.peopleKind] || [];
  const q = $('people-filter').value.trim().toLowerCase();
  const filtered = list.filter(p => !q || p.login.toLowerCase().includes(q));
  const visible = filtered.slice(0, state.peopleLimit);
  $('people').replaceChildren(...(visible.length ? visible.map(personRow)
    : [element('p', 'desc', state.extras ? 'No ' + state.peopleKind + ' match.' : 'Loading people…')]));
  $('people-more').hidden = visible.length >= filtered.length;
  for (const [id, kind] of [['people-followers', 'followers'], ['people-following', 'following']]) {
    $(id).classList.toggle('active', state.peopleKind === kind);
    $(id).setAttribute('aria-pressed', String(state.peopleKind === kind));
  }
}
function renderStarred() {
  const list = state.extras?.starred || [];
  const q = $('starred-filter').value.trim().toLowerCase();
  const filtered = list.filter(r => !q || [r.full_name, r.description, r.language].some(v => String(v || '').toLowerCase().includes(q)));
  const visible = filtered.slice(0, state.starredLimit);
  $('starred').replaceChildren(...(visible.length ? visible.map(repo => {
    const card = element('article', 'repo starred-card');
    card.style.setProperty('--lang-color', languageColor(repo.language));
    const top = element('div', 'repo-top');
    top.append(safeLink(repo.html_url, repo.full_name || repo.name), element('span', 'repo-badge', 'Public'));
    const info = element('div', 'repo-info');
    const lang = element('span', 'language'); lang.append(element('i'), document.createTextNode(repo.language || 'Unclassified'));
    info.append(lang, element('span', '', '☆ ' + number(repo.stargazers_count)), element('span', '', '⑂ ' + number(repo.forks_count)));
    card.append(top, element('p', '', repo.description || 'No repository description'), info);
    return card;
  }) : [element('p', 'desc', state.extras ? 'No starred repositories match.' : 'Loading starred repositories…')]));
  $('starred-more').hidden = visible.length >= filtered.length;
  setText('tab-starred', state.extras ? number(list.length) + (list.length >= 100 ? '+' : '') : '');
}
function renderOrganizations(orgs) {
  setText('tab-orgs', number(orgs.length));
  setText('orgs-count', orgs.length ? number(orgs.length) + ' total' : '');
  $('organizations').replaceChildren(...(orgs.length ? orgs.map(org => {
    const row = element('div', 'person-row');
    const img = element('img', 'person-avatar org-avatar'); img.src = safeGithubUrl(org.avatar_url, true) || './favicon.svg';
    img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
    img.onerror = () => { img.onerror = null; img.src = './favicon.svg'; };
    const info = element('div', 'person-info');
    info.append(safeLink(org.html_url || ('https://github.com/' + org.login), org.login),
      element('small', '', org.description || 'Organization'));
    const explore = action('Explore', () => search(org.login), 'Explore ' + org.login);
    row.append(img, info, explore);
    return row;
  }) : [element('p', 'desc', 'No public organizations.')]));
  $('side-orgs').replaceChildren(...orgs.slice(0, 8).map(org => {
    const b = action('', () => search(org.login), 'Explore organization ' + org.login);
    b.className = 'side-org';
    const img = element('img'); img.src = safeGithubUrl(org.avatar_url, true) || './favicon.svg'; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
    b.append(img, element('small', '', org.login));
    return b;
  }));
  $('side-orgs-panel').hidden = !orgs.length;
}
function renderGists(gists) {
  $('gists').replaceChildren(...(gists.length ? gists.slice(0, 8).map(gist => {
    const row = element('div', 'event-row');
    const symbol = element('span', 'event-icon', '</>'); symbol.dataset.tone = 'violet'; symbol.setAttribute('aria-hidden', 'true');
    const left = element('div');
    left.append(safeLink(gist.html_url, gistTitle(gist)),
      element('small', '', Object.keys(gist.files || {}).length + ' file(s) · updated ' + dateOnly(gist.updated_at)));
    row.append(symbol, left, element('span', '', gist.public ? 'Public' : 'Secret'));
    return row;
  }) : [element('p', 'desc', 'No public gists.')]));
}
async function loadExtras(login) {
  extrasController?.abort();
  const c = new AbortController(); extrasController = c;
  state.peopleLimit = 24; state.starredLimit = 12;
  try {
    const extras = await loadProfileExtras(login, { signal: c.signal });
    if (c.signal.aborted || state.data?.profile.login !== login) return;
    state.extras = extras;
    renderPeople(); renderStarred(); renderOrganizations(extras.organizations); renderGists(extras.gists);
    $('rail-followers').replaceChildren(...(extras.followers.length
      ? extras.followers.slice(0, 5).map(personRow) : [element('p', 'desc', 'No public followers returned.')]));
    if (extras.errors.length) setText('starred-desc', 'Some lists are unavailable right now: ' + extras.errors.map(e => e.name).join(', ') + '.');
  } catch (error) {
    if (c.signal.aborted) return;
    for (const id of ['people', 'starred', 'organizations', 'gists', 'rail-followers'])
      $(id).replaceChildren(element('p', 'desc', error.message || 'Unavailable.'));
  }
}
async function loadReleasesPanel() {
  if (!state.data) return;
  const login = state.data.profile.login;
  $('releases').replaceChildren(element('p', 'desc', 'Loading releases…'));
  try {
    const releases = await loadReleases(login, state.data.repos);
    if (state.data?.profile.login !== login) return;
    $('releases').replaceChildren(...(releases.length ? releases.map(rel => {
      const row = element('div', 'event-row');
      const symbol = element('span', 'event-icon', '◇'); symbol.dataset.tone = 'blue'; symbol.setAttribute('aria-hidden', 'true');
      const left = element('div');
      left.append(safeLink(rel.html_url, rel.repo + ' ' + (rel.tag_name || '')),
        element('small', '', (rel.name && rel.name !== rel.tag_name ? rel.name + ' · ' : '') + dateOnly(rel.published_at)));
      row.append(symbol, left, element('span', '', rel.prerelease ? 'Pre-release' : 'Release'));
      return row;
    }) : [element('p', 'desc', 'No releases on the top original repositories.')]));
  } catch (error) {
    if (state.data?.profile.login === login) $('releases').replaceChildren(element('p', 'desc', error.message));
  }
}
async function loadTrendingPanel() {
  trendingController?.abort();
  const c = new AbortController(); trendingController = c;
  $('trending').replaceChildren(element('p', 'desc', 'Loading trending search…'));
  try {
    const items = await loadTrending(Number($('trending-days').value), { signal: c.signal });
    if (c.signal.aborted) return;
    $('trending').replaceChildren(...items.map((repo, i) => {
      const row = element('div', 'event-row trending-row');
      const left = element('div');
      left.append(safeLink(repo.html_url, repo.full_name),
        element('small', '', (repo.description || repo.language || 'Repository').slice(0, 90)));
      row.append(element('span', 'trend-rank', String(i + 1)), left, element('span', '', '☆ ' + number(repo.stargazers_count)));
      return row;
    }));
  } catch (error) {
    if (!c.signal.aborted) $('trending').replaceChildren(element('p', 'desc', error.message));
  }
}
$('trending-days').addEventListener('change', loadTrendingPanel);
$('load-releases').addEventListener('click', loadReleasesPanel);
$('people-followers').addEventListener('click', () => { state.peopleKind = 'followers'; state.peopleLimit = 24; renderPeople(); });
$('people-following').addEventListener('click', () => { state.peopleKind = 'following'; state.peopleLimit = 24; renderPeople(); });
$('people-filter').addEventListener('input', () => { state.peopleLimit = 24; renderPeople(); });
$('people-more').addEventListener('click', () => { state.peopleLimit += 24; renderPeople(); });
$('starred-filter').addEventListener('input', () => { state.starredLimit = 12; renderStarred(); });
$('starred-more').addEventListener('click', () => { state.starredLimit += 12; renderStarred(); });
$('followers-count').addEventListener('click', () => { state.peopleKind = 'followers'; renderPeople(); $('people-section').scrollIntoView({ behavior: 'smooth' }); });
$('following-count').addEventListener('click', () => { state.peopleKind = 'following'; renderPeople(); $('people-section').scrollIntoView({ behavior: 'smooth' }); });
$('load-bytes').addEventListener('click', async () => {
  if (!state.data) return;
  const login = state.data.profile.login;
  $('load-bytes').disabled = true;
  $('language-bytes').replaceChildren(element('p', 'desc', 'Loading language bytes…'));
  try {
    const { languages, sampled, requested } = await loadLanguageBytes(login, state.data.repos);
    if (state.data?.profile.login !== login) return;
    const ranked = languageBreakdown(languages);
    const total = ranked.reduce((s, e) => s + e.bytes, 0);
    setText('bytes-desc', 'Sampled ' + sampled + ' of top ' + requested + ' original repositories · ' + formatBytes(total) + ' of source code.');
    $('language-bytes').replaceChildren(...(ranked.length ? ranked.slice(0, 10).map(entry => {
      const row = element('div', 'detail-language');
      const text = element('div', '');
      text.append(element('span', '', entry.name), element('strong', '', formatBytes(entry.bytes) + ' · ' + entry.percent.toFixed(1) + '%'));
      const bar = element('div', 'detail-bar'); const fill = element('span');
      fill.style.width = entry.percent + '%'; fill.style.setProperty('--lang-color', languageColor(entry.name));
      bar.append(fill); row.append(text, bar); return row;
    }) : [element('p', 'desc', 'No language byte data returned.')]));
  } catch (error) {
    $('language-bytes').replaceChildren(element('p', 'desc', error.message));
  } finally { $('load-bytes').disabled = false; }
});
$('global-search').addEventListener('submit', async event => {
  event.preventDefault();
  const query = $('global-query').value, type = $('global-type').value;
  globalController?.abort(); const c = new AbortController(); globalController = c;
  $('global-results').replaceChildren(element('p', 'desc', 'Searching GitHub…'));
  try {
    const items = await searchGitHub(query, type, { signal: c.signal });
    if (c.signal.aborted) return;
    $('global-results').replaceChildren(...(items.length ? items.map(item =>
      type === 'users' ? personRow(item) : (() => {
        const row = element('div', 'event-row');
        const left = element('div');
        left.append(safeLink(item.html_url, item.full_name),
          element('small', '', (item.description || item.language || 'Repository').slice(0, 110)));
        const explore = action('Owner', () => search(item.owner.login), 'Explore ' + item.owner.login);
        row.append(element('span', 'event-icon', '▤'), left, element('span', '', '☆ ' + number(item.stargazers_count)), explore);
        return row;
      })()) : [element('p', 'desc', 'No results.')]));
  } catch (error) {
    if (!c.signal.aborted) $('global-results').replaceChildren(element('p', 'desc', error.message));
  }
});
// Share card actions
function explorerUrl() {
  const url = new URL(location.href);
  url.searchParams.set('user', state.data.profile.login); url.hash = '';
  return url.href;
}
async function copyText(text, id, label) {
  try { await navigator.clipboard.writeText(text); setText(id, 'Copied!'); }
  catch { setText(id, 'Copy unavailable'); }
  setTimeout(() => setText(id, label), 2000);
}
$('share-copy').addEventListener('click', () => { if (state.data) copyText(explorerUrl(), 'share-copy', 'Copy link'); });
$('share-embed').addEventListener('click', () => {
  if (!state.data) return;
  const p = state.data.profile;
  copyText('[![GitHub Explorer — ' + p.login + '](' + (safeGithubUrl(p.avatar_url, true) || '') + ')](' + explorerUrl() + ')', 'share-embed', 'Embed');
});
$('share-png').addEventListener('click', async () => {
  if (!state.data) return;
  const { profile, repos } = state.data, stats = summarize(repos);
  const canvas = document.createElement('canvas'); canvas.width = 1200; canvas.height = 630;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 1200, 630);
  grad.addColorStop(0, '#160b33'); grad.addColorStop(.55, '#4c1d95'); grad.addColorStop(1, '#1e3a8a');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 1200, 630);
  ctx.fillStyle = 'rgba(255,255,255,.08)';
  for (const [x, y, r] of [[1050, 80, 190], [1120, 540, 240], [90, 580, 150]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#c4b5fd'; ctx.font = '700 30px system-ui, sans-serif';
  ctx.fillText('</>  GitHub Explorer', 70, 85);
  ctx.textAlign = 'right'; ctx.fillText('github.com/' + profile.login, 1130, 85); ctx.textAlign = 'left';
  const drawText = () => {
    ctx.fillStyle = '#ffffff'; ctx.font = '800 76px system-ui, sans-serif';
    ctx.fillText(String(profile.name || profile.login).slice(0, 26), 330, 275);
    ctx.fillStyle = '#ddd6fe'; ctx.font = '400 36px system-ui, sans-serif';
    ctx.fillText('@' + profile.login + (profile.location ? ' · ' + profile.location : ''), 332, 335);
    const items = [[number(profile.followers), 'Followers'], [number(profile.following), 'Following'],
      [number(stats.stars), 'Stars'], [number(profile.public_repos), 'Public repos']];
    items.forEach(([value, label], i) => {
      const x = 80 + i * 275;
      ctx.fillStyle = 'rgba(255,255,255,.10)';
      ctx.beginPath(); ctx.roundRect(x, 430, 245, 130, 24); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = '800 52px system-ui, sans-serif'; ctx.fillText(value, x + 28, 500);
      ctx.fillStyle = '#c4b5fd'; ctx.font = '600 26px system-ui, sans-serif'; ctx.fillText(label, x + 28, 540);
    });
    canvas.toBlob(blob => {
      if (!blob) { setText('share-note', 'PNG generation unavailable in this browser.'); return; }
      const url = URL.createObjectURL(blob); const link = element('a');
      link.href = url; link.download = profile.login + '-github-card.png'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setText('share-note', 'Share card PNG downloaded.');
    }, 'image/png');
  };
  const img = new Image(); img.crossOrigin = 'anonymous'; img.referrerPolicy = 'no-referrer';
  img.onload = () => {
    ctx.save(); ctx.beginPath(); ctx.arc(185, 265, 105, 0, 7); ctx.clip();
    ctx.drawImage(img, 80, 160, 210, 210); ctx.restore();
    ctx.strokeStyle = '#a855f7'; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(185, 265, 108, 0, 7); ctx.stroke();
    drawText();
  };
  img.onerror = () => {
    ctx.fillStyle = '#7c3aed'; ctx.beginPath(); ctx.arc(185, 265, 105, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '800 92px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(String(profile.login).slice(0, 1).toUpperCase(), 185, 300); ctx.textAlign = 'left';
    drawText();
  };
  img.src = safeGithubUrl(profile.avatar_url, true) || './favicon.svg';
});
// Accent + density customization (matching dark/light)
const ACCENTS = { violet: '#a855f7', blue: '#3b82f6', teal: '#14b8a6', rose: '#f43f5e', amber: '#f59e0b' };
function applyAccent(name) {
  const color = ACCENTS[name] || ACCENTS.violet;
  document.documentElement.style.setProperty('--accent-live', color);
  $('accent-select').value = ACCENTS[name] ? name : 'violet';
  try { localStorage.setItem('github-explorer-accent', $('accent-select').value); } catch {}
}
try { applyAccent(localStorage.getItem('github-explorer-accent') || 'violet'); } catch { applyAccent('violet'); }
$('accent-select').addEventListener('change', () => applyAccent($('accent-select').value));
function applyDensity(compact) {
  document.body.classList.toggle('compact', compact);
  $('density-toggle').setAttribute('aria-pressed', String(compact));
  $('density-toggle').textContent = compact ? 'Comfortable' : 'Compact';
  try { localStorage.setItem('github-explorer-density', compact ? 'compact' : 'comfortable'); } catch {}
}
try { applyDensity(localStorage.getItem('github-explorer-density') === 'compact'); } catch {}
$('density-toggle').addEventListener('click', () => applyDensity(!document.body.classList.contains('compact')));
// Saved views
let savedViews = [];
try { savedViews = JSON.parse(localStorage.getItem('github-explorer-views') || '[]'); if (!Array.isArray(savedViews)) savedViews = []; } catch {}
function persistViews() { try { localStorage.setItem('github-explorer-views', JSON.stringify(savedViews.slice(0, 12))); } catch {} }
function renderSavedViews() {
  $('saved-views').replaceChildren(...(savedViews.length ? savedViews.map((view, index) => {
    const row = element('div', 'saved-view-row');
    const open = action(view.name, async () => {
      theme(view.theme === 'light' ? 'light' : 'dark'); applyAccent(view.accent || 'violet');
      await search(view.user);
      if (!state.data) return;
      for (const [id, value] of Object.entries(view.filters || {})) if ($(id)) $(id).value = value;
      $('saved-filter').checked = Boolean(view.onlySaved);
      renderRepos();
      $('repository-section').scrollIntoView({ behavior: 'smooth' });
    }, 'Open saved view ' + view.name);
    open.className = 'saved-view-open';
    const remove = action('×', () => { savedViews.splice(index, 1); persistViews(); renderSavedViews(); }, 'Delete saved view ' + view.name);
    remove.className = 'save-button';
    row.append(open, element('small', '', '@' + view.user), remove);
    return row;
  }) : [element('p', 'desc', 'No saved views yet.')]));
}
renderSavedViews();
$('save-view').addEventListener('click', () => {
  if (!state.data) return;
  const name = $('view-name').value.trim() || state.data.profile.login + ' view';
  const filters = {};
  for (const id of ['repo-filter', 'repo-type', 'repo-sort', 'language-filter', 'status-filter', 'topic-filter', 'homepage-filter', 'license-filter'])
    filters[id] = $(id).value;
  savedViews = [{ name, user: state.data.profile.login, theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
    accent: $('accent-select').value, filters, onlySaved: $('saved-filter').checked },
    ...savedViews.filter(v => v.name.toLowerCase() !== name.toLowerCase())].slice(0, 12);
  persistViews(); renderSavedViews(); $('view-name').value = '';
});

const initial = new URLSearchParams(location.search).get('user') || DEFAULT_USER;
search(initial, { updateUrl: false });
