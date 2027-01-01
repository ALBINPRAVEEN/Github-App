import { DEFAULT_USER, validUsername, loadProfile, summarize, filterRepos, safeGithubUrl, filterAdvanced, repoPulse, exportReposCsv, languageBreakdown, loadRepoDetail, loadEvents, languageColor, topicCounts, topRepositories, repoInsights, exportReposJson, profileSummary, loadRateLimit } from './github.js';

const $ = id => document.getElementById(id);
const number = value => Number(value || 0).toLocaleString('en-CA');
const PAGE_SIZE = 8;
const state = { data: null, limit: PAGE_SIZE, controller: null };
const cache = new Map(), detailCache = new Map();
let detailController, eventController, compareController;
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
theme(savedTheme === 'dark' || (!savedTheme && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light');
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
  state.controller?.abort(); detailController?.abort(); eventController?.abort(); compareController?.abort();
  $('repo-dialog').close(); $('compare-dialog').close();
  $('events').replaceChildren(); $('load-events').disabled=false;
  const controller = new AbortController();
  state.controller = controller;
  $('error').hidden = true;
  $('status').hidden = false;
  $('dashboard').hidden = $('profile').hidden = $('section-nav').hidden = $('side-detail').hidden = $('profile-tools').hidden = true;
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
      const line=element('div','compare-row');line.append(element('strong','',number(v1)),element('span','',label),element('strong','',number(v2)));grid.append(line);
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
const initial = new URLSearchParams(location.search).get('user') || DEFAULT_USER;
search(initial, { updateUrl: false });
