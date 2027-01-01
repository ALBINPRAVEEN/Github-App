'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number(n||0).toLocaleString('en-CA');
const LANG_COLORS={Python:'#5b8fd6',JavaScript:'#e8c37a',TypeScript:'#5b7fd6',CSS:'#a78bfa',HTML:'#e08a6d',Shell:'#5fd3a4',Java:'#d67a5b',C:'#9aa0ae','C++':'#e08ab4','C#':'#7ab86d',PHP:'#8b93c9',Go:'#5fc4d3',Rust:'#d69a5b',Ruby:'#d65b6d',Swift:'#e89a5b',Kotlin:'#a78bfa',Dart:'#5bc4d6'};
const params=new URLSearchParams(location.search);
const FIXTURE=params.get('fixture')==='1';
const state={user:params.get('user')||'ALBINPRAVEEN',profile:null,repos:[],starred:null,people:{},gists:null,orgs:null,
  activity:[],activityShown:20,repoShown:30,repoPage:1,starredShown:30,peopleTab:'followers',peopleShown:30,partial:false};
const store={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}},
  set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const cache={get(k){try{const v=JSON.parse(sessionStorage.getItem('ghx-cache-'+k)||'null');
  return v&&Date.now()-v.at<600000?v.data:null}catch(e){return null}},
  set(k,data){try{sessionStorage.setItem('ghx-cache-'+k,JSON.stringify({at:Date.now(),data}))}catch(e){}}};
let toastTimer;
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),2600);}
function setStatus(msg,error){const s=$('#status');s.textContent=msg;s.classList.toggle('error',!!error);}
function avatarSrc(url,login){if(url)return url;
  const initial=esc((login||'?').charAt(0).toUpperCase());
  return 'data:image/svg+xml;utf8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#33365c"/><text x="50" y="64" font-family="system-ui" font-size="44" font-weight="700" fill="#aab0ff" text-anchor="middle">'+initial+'</text></svg>');}
function openDetail(title,html){$('#repoDialogTitle').textContent=title;
  $('#repoDialogBody').innerHTML=html;const d=$('#repoDialog');if(!d.open)d.showModal();}
function openProfileDetail(){const p=state.profile;if(!p)return;const t=totals(state.repos);
  openDetail(p.name||p.login,
   '<div class="mini"><img src="'+esc(avatarSrc(p.avatar_url,p.login))+'" alt="" width="64" height="64">'+
   '<div class="body"><strong>@'+esc(p.login)+'</strong><span>'+esc(p.type||'User')+'</span></div></div>'+
   '<p>'+esc(p.bio||'No bio')+'</p><div class="kv">'+
   '<div><span>Public repos</span><strong>'+fmt(p.public_repos)+'</strong></div>'+
   '<div><span>Original loaded</span><strong>'+fmt(t.original)+'</strong></div>'+
   '<div><span>Stars</span><strong>'+fmt(t.stars)+'</strong></div>'+
   '<div><span>Forks</span><strong>'+fmt(t.forks)+'</strong></div>'+
   '<div><span>Followers</span><strong>'+fmt(p.followers)+'</strong></div>'+
   '<div><span>Following</span><strong>'+fmt(p.following)+'</strong></div>'+
   '<div><span>Public gists</span><strong>'+fmt(p.public_gists)+'</strong></div>'+
   '<div><span>Location</span><strong>'+esc(p.location||'—')+'</strong></div>'+
   '<div><span>Company</span><strong>'+esc(p.company||'—')+'</strong></div>'+
   '<div><span>Website</span><strong>'+esc(p.blog||'—')+'</strong></div>'+
   '<div><span>Joined</span><strong>'+new Date(p.created_at).toLocaleDateString('en-CA')+'</strong></div></div>'+
   '<div class="row gap wrap"><button class="btn primary" type="button" id="detailRepos">View repositories</button>'+
   '<button class="btn" type="button" id="detailCopyUser">Copy username</button></div>');
  $('#detailRepos').addEventListener('click',()=>{$('#repoDialog').close();showView('repos');});
  $('#detailCopyUser').addEventListener('click',()=>copyText(p.login,'Username copied'));}
async function openGist(id){openDetail('Gist','<p class="muted">Loading gist…</p>');
  try{let g;
    if(FIXTURE)g={description:'Sample gist',files:{'note.md':{language:'Markdown',content:'# Sample gist\nEverything stays in the app.'}}};
    else g=await api('/gists/'+encodeURIComponent(id));
    openDetail(g.description||'Gist','<p class="muted small">Loaded inside GitHub Explorer.</p>'+
     Object.entries(g.files||{}).map(([name,f])=>'<h4>'+esc(name)+' <span class="muted">· '+esc(f.language||'Text')+'</span></h4>'+
      '<pre class="code">'+esc(f.content||'(content unavailable)')+'</pre>').join('')+
     '<button class="btn" type="button" id="gistCopy">Copy gist text</button>');
    $('#gistCopy').addEventListener('click',()=>copyText(
      Object.values(g.files||{}).map(f=>f.content||'').join('\n\n'),'Gist text copied'));
  }catch(e){openDetail('Gist','<p class="muted">'+esc(e.message)+'</p>');}}
function openRelease(x){openDetail((x.repo?x.repo+' ':'')+x.tag_name,
  '<p><strong>'+esc(x.name||x.tag_name)+'</strong></p><p class="muted small">Published '+
  new Date(x.published_at).toLocaleString('en-CA')+'</p><pre class="code">'+
  esc(x.body||'No release notes provided.')+'</pre>'+
  '<button class="btn" type="button" id="releaseCopy">Copy release notes</button>');
  $('#releaseCopy').addEventListener('click',()=>copyText(x.body||x.tag_name,'Release notes copied'));}
async function copyText(text,msg){
  try{await navigator.clipboard.writeText(text);}
  catch(e){const ta=document.createElement('textarea');ta.value=text;document.body.appendChild(ta);
    ta.select();document.execCommand('copy');ta.remove();}
  toast(msg||'Copied');}
function download(name,content,type){const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),4000);}
/* ---------- fixture (explicit ?fixture=1 only, labelled in UI) ---------- */
function fixtureData(user){
  const langs=['Python','CSS','JavaScript','HTML','Shell','TypeScript'];
  const repos=Array.from({length:42},(_,i)=>({id:i+1,name:'project-'+(i+1),full_name:user+'/project-'+(i+1),
    description:'Sample repository '+(i+1)+' for interface testing.',fork:i%6===5,archived:i%17===16,
    language:langs[i%langs.length],stargazers_count:(42-i)*3,forks_count:i%9,watchers_count:(42-i)*2,
    open_issues_count:i%7,size:120+i*37,topics:i%3?['web','ui']:['api'],license:i%4?{spdx_id:'MIT'}:null,
    homepage:i%5?'https://example.com':'',html_url:'https://github.com/'+user+'/project-'+(i+1),
    clone_url:'https://github.com/'+user+'/project-'+(i+1)+'.git',default_branch:'main',
    created_at:new Date(Date.now()-(i+30)*864e5).toISOString(),
    updated_at:new Date(Date.now()-i*36e5).toISOString(),
    pushed_at:new Date(Date.now()-(i%80)*864e5).toISOString(),owner:{login:user}}));
  const people=n=>Array.from({length:n},(_,i)=>({login:'user'+(i+1),avatar_url:'',html_url:'https://github.com/user'+(i+1),type:'User'}));
  return{profile:{login:user,name:user==='ALBINPRAVEEN'?'ALBIN PRAVEEN':user,avatar_url:'',
    bio:'A hacker does for love what others would not do for money.',location:'London, Ontario',
    blog:'albinpraveen.com',company:'',twitter_username:'',hireable:false,
    followers:61,following:0,public_repos:repos.length,public_gists:2,created_at:'2020-07-01T00:00:00Z',
    html_url:'https://github.com/'+user},
    repos,followers:people(12),following:people(4),orgs:[{login:'example-org',avatar_url:'',description:'Sample organization'}],
    gists:[{id:'1',description:'Sample gist',html_url:'https://gist.github.com/1',files:{'note.md':{language:'Markdown'}},updated_at:new Date().toISOString()}],
    starred:repos.slice(0,9)};
}
/* ---------- API ---------- */
async function api(path){
  if(FIXTURE)throw new Error('fixture');
  const r=await fetch('https://api.github.com'+path,{headers:{Accept:'application/vnd.github+json'}});
  if(r.status===403||r.status===429)throw new Error('GitHub API rate limit reached. Please wait a little and refresh.');
  if(r.status===404)throw new Error('Not found on GitHub. Check the username and try again.');
  if(!r.ok)throw new Error('GitHub API error ('+r.status+'). Please try again.');
  return r.json();}
async function apiPages(path,maxPages){
  let out=[];for(let p=1;p<=(maxPages||1);p++){
    const sep=path.includes('?')?'&':'?';
    const page=await api(path+sep+'per_page=100&page='+p);
    if(!Array.isArray(page)||!page.length)break;out=out.concat(page);
    if(page.length<100)break;}
  return out;}
const originals=()=>state.repos.filter(r=>!r.fork);
function totals(repos){const o=repos.filter(r=>!r.fork);return{
  stars:o.reduce((a,r)=>a+(r.stargazers_count||0),0),
  forks:o.reduce((a,r)=>a+(r.forks_count||0),0),
  issues:o.reduce((a,r)=>a+(r.open_issues_count||0),0),original:o.length};}
/* ---------- rendering ---------- */
function greeting(){const h=new Date().getHours();
  return h<12?'Good morning':h<18?'Good afternoon':'Good evening';}
function renderProfile(){
  const p=state.profile,t=totals(state.repos);
  document.title='GitHub Explorer — '+p.login;
  $('#greeting').textContent=greeting()+', '+(p.name||p.login).split(' ')[0].toUpperCase();
  $('#greetingUser').textContent='';
  $('#greetingDate').firstChild.textContent=new Date().toLocaleDateString('en-CA',{weekday:'long',month:'short',day:'numeric'})+" · Here's what's happening across your GitHub.";
  $('#sideName').textContent=p.name||p.login;$('#sideLogin').textContent='@'+p.login;
  $('#sideAvatar').src=avatarSrc(p.avatar_url,p.login);$('#topAvatar').src=avatarSrc(p.avatar_url,p.login);
  const monthAgo=Date.now()-30*864e5;
  const pushedMonth=state.repos.filter(r=>new Date(r.pushed_at)>monthAgo).length;
  const createdMonth=state.repos.filter(r=>new Date(r.created_at)>monthAgo).length;
  $('#mReposSub').innerHTML='All public repositories'+(createdMonth?' · <span class="derived">+'+fmt(createdMonth)+' created this month</span>':'');
  $('#mFollowersSub').textContent='Public profile · following '+fmt(p.following);
  $('#mStarsSub').innerHTML='Original repositories'+(pushedMonth?' · <span class="derived">'+fmt(pushedMonth)+' pushed this month</span>':'');
  $('#mForksSub').textContent='Original repositories · '+fmt(state.repos.filter(r=>r.fork).length)+' forked loaded';
  $('#avatar').src=p.avatar_url||'';$('#avatar').alt=p.login+' avatar';
  $('#shareAvatar').src=p.avatar_url||'';
  $('#profileName').textContent=p.name||p.login;
  $('#profileLogin').textContent='@'+p.login;
  $('#profileBio').textContent=p.bio||'';
  const meta=[];
  if(p.company)meta.push('▦ '+p.company);
  if(p.location)meta.push('◎ '+p.location);
  if(p.blog)meta.push('⌁ '+p.blog.replace(/^https?:\/\//,''));
  if(p.twitter_username)meta.push('𝕏 @'+p.twitter_username);
  if(p.hireable)meta.push('● Open to opportunities');
  $('#profileMeta').innerHTML=meta.map(m=>'<li>'+esc(m)+'</li>').join('');
  $('#profileJoined').textContent='Joined '+new Date(p.created_at).toLocaleDateString('en-CA',{month:'long',year:'numeric'});
  $('#countFollowers').textContent=fmt(p.followers);$('#countFollowing').textContent=fmt(p.following);
  $('#countRepos').textContent=fmt(p.public_repos);$('#sideGists').textContent=fmt(p.public_gists);
  $('#avatar').src=avatarSrc(p.avatar_url,p.login);$('#shareAvatar').src=avatarSrc(p.avatar_url,p.login);
  $('#sideRepos').textContent=fmt(p.public_repos);$('#sideFollowing').textContent=fmt(p.following);
  $('#sideOriginal').textContent=fmt(t.original);
  $('#tabRepos').textContent=fmt(p.public_repos);$('#tabGists').textContent=fmt(p.public_gists);
  $('#tabFollowers').textContent=fmt(p.followers);
  $('#heroName').textContent=(p.name||p.login).toUpperCase();
  $('#heroSub').textContent='@'+p.login+(p.location?' · '+p.location:'')+' · '+fmt(p.public_repos)+' public repositories';
  const badges=[];
  if(t.stars>=1000)badges.push('★ 1,000+ stars');
  if(t.original>=100)badges.push('▤ 100+ original projects');
  if(p.followers>=50)badges.push('◉ 50+ followers');
  const years=Math.floor((Date.now()-new Date(p.created_at))/315576e5);
  if(years>=3)badges.push('◷ '+years+' years on GitHub');
  $('#heroBadges').innerHTML=badges.map(b=>'<span class="badge">'+esc(b)+'</span>').join('');
  $('#mRepos').textContent=fmt(p.public_repos);$('#mFollowers').textContent=fmt(p.followers);
  $('#mStars').textContent=fmt(t.stars);$('#mForks').textContent=fmt(t.forks);
  $('#shareUrl').textContent='github.com/'+p.login;
  $('#shareName').textContent=p.name||p.login;
  $('#shareSub').textContent='@'+p.login+(p.location?' · '+p.location:'');
  $('#shareFollowers').textContent=fmt(p.followers);$('#shareFollowing').textContent=fmt(p.following);
  $('#shareStars').textContent=fmt(t.stars);$('#shareRepos').textContent=fmt(p.public_repos);
  $('#repoPublicPill').textContent=fmt(p.public_repos)+' public';
  renderPulse();renderLanguages();renderBreakdown();renderTop();renderTopicsHealth();renderRepoFilters();renderRepos();
}
function renderPulse(){
  const days=90,counts=new Array(days).fill(0),today=new Date();today.setUTCHours(0,0,0,0);
  state.repos.forEach(r=>{if(!r.pushed_at)return;const d=new Date(r.pushed_at);d.setUTCHours(0,0,0,0);
    const idx=days-1-Math.round((today-d)/864e5);if(idx>=0&&idx<days)counts[idx]++;});
  $('#pulseTotal').textContent=fmt(counts.reduce((a,b)=>a+b,0));
  $('#pulseGrid').innerHTML=counts.map((c,i)=>{
    const date=new Date(today-(days-1-i)*864e5).toISOString().slice(0,10);
    const lvl=c===0?'':c===1?'l1':c===2?'l2':c<=4?'l3':'l4';
    return '<button type="button" class="'+lvl+'" data-date="'+date+'" data-count="'+c+'" aria-label="'+date+': '+c+' repositories pushed" title="'+date+' · '+c+' repos pushed"></button>';}).join('');
  $$('#pulseGrid button').forEach(b=>b.addEventListener('click',()=>{
    $('#pulseDetail').textContent=b.dataset.date+' · '+b.dataset.count+' repos last pushed';}));
}
function langCounts(){const m={};originals().forEach(r=>{const l=r.language||'Other';m[l]=(m[l]||0)+1;});
  return Object.entries(m).sort((a,b)=>b[1]-a[1]);}
function renderLanguages(){
  const entries=langCounts(),total=originals().length||1;
  const shown=entries.slice(0,5);
  $('#langList').innerHTML=shown.length?shown.map(([l,c])=>
    '<button type="button" class="bar-row bar-btn" data-lang="'+esc(l==='Other'?'':l)+'">'+
    '<span class="dot" style="background:'+(LANG_COLORS[l]||'#9aa0ae')+'"></span><span>'+esc(l)+'</span>'+
    '<span class="bar"><i style="width:'+Math.round(c/total*100)+'%;background:'+(LANG_COLORS[l]||'var(--accent)')+'"></i></span>'+
    '<strong>'+c+' · '+Math.round(c/total*100)+'%</strong></button>').join('')
    :'<p class="muted">No language data loaded.</p>';
  $$('#langList button').forEach(b=>b.addEventListener('click',()=>{
    $('#langFilter').value=b.dataset.lang;state.repoPage=1;showView('repos');renderRepos();
    toast(b.dataset.lang?'Filtered to '+b.dataset.lang:'Showing all languages');}));
}
function renderBreakdown(){
  const t=totals(state.repos),forks=state.repos.length-t.original,total=state.repos.length||1;
  const per=t.original?(t.stars/t.original).toFixed(1):'0';
  const row=(label,sub,val,pct)=>'<div class="break-row"><div>'+label+'<small>'+sub+'</small></div>'+
    '<span class="bar break-bar"><i style="width:'+Math.max(2,Math.round(pct))+'%"></i></span><strong>'+val+'</strong></div>';
  $('#breakdown').innerHTML=
   row('Original projects','Non-fork repositories',fmt(t.original),t.original/total*100)+
   row('Forked projects','Public forks',fmt(forks),forks/total*100)+
   row('Stars per project','Average on original repos',per,Math.min(100,per*4))+
   row('Open issues &amp; PRs','Across original repos',fmt(t.issues),Math.min(100,t.issues));
}
function repoCard(r){
  return '<button type="button" class="repo-card" data-repo="'+esc(r.full_name)+'"><strong>'+esc(r.name)+'</strong>'+
   '<p>'+esc(r.description||'No description')+'</p><span class="repo-meta">'+
   (r.language?'<span><span class="dot" style="display:inline-block;background:'+(LANG_COLORS[r.language]||'#9aa0ae')+'"></span> '+esc(r.language)+'</span>':'')+
   '<span>★ '+fmt(r.stargazers_count)+'</span><span>⑂ '+fmt(r.forks_count)+'</span>'+
   '<span>'+new Date(r.pushed_at||r.updated_at).toLocaleDateString('en-CA')+'</span></span></button>';}
function renderTop(){
  const top=[...originals()].sort((a,b)=>b.stargazers_count-a.stargazers_count).slice(0,6);
  $('#topRepos').innerHTML=top.length?top.map(repoCard).join(''):'<p class="muted">No original repositories loaded.</p>';
  bindRepoCards($('#topRepos'));}
function derivedTags(){
  const stop=new Set(['the','and','for','with','app','web','using','your','this','that','from','into','github','repo','project','simple','based','online','free','open','source','tool','tools','system','management','website','site','page','user','users','data','file','files','code','new','all','one','api']);
  const counts={};
  const add=(t,w)=>{t=String(t||'').toLowerCase().replace(/[^a-z0-9+#.-]/g,'');if(t.length<3||stop.has(t))return;counts[t]=(counts[t]||0)+w;};
  originals().forEach(r=>{
    if(r.language)add(r.language,2);
    (r.name||'').split(/[-_\s]+/).forEach(t=>add(t,2));
    (r.description||'').split(/[^A-Za-z0-9+#.-]+/).forEach(t=>add(t,1));
  });
  return Object.entries(counts).filter(([,c])=>c>=3).sort((a,b)=>b[1]-a[1]).slice(0,24);
}
function renderTopicsHealth(){
  const topics={};originals().forEach(r=>(r.topics||[]).forEach(t=>topics[t]=(topics[t]||0)+1));
  const real=Object.entries(topics).sort((a,b)=>b[1]-a[1]).slice(0,24);
  if(real.length){
    $('#topicNote').textContent='GitHub topics set on your repositories. Click a topic to filter repositories.';
    $('#topicCloud').innerHTML=real.map(([t,c])=>'<button type="button" class="chip" data-topic="'+esc(t)+'">'+esc(t)+' \u00b7 '+c+'</button>').join('');
    $$('#topicCloud .chip').forEach(b=>b.addEventListener('click',()=>{
      $('#topicFilter').value=b.dataset.topic;$('#repoSearch').value='';showView('repos');renderRepos();}));
  }else{
    const derived=derivedTags();
    $('#topicNote').textContent='No GitHub topics are set on these repositories yet \u2014 showing tags derived from repository names, descriptions and languages. Click a tag to filter repositories.';
    $('#topicCloud').innerHTML=derived.length?derived.map(([t,c])=>'<button type="button" class="chip" data-tag="'+esc(t)+'">'+esc(t)+' \u00b7 '+c+'</button>').join('')
      :'<span class="muted">No tags could be derived from the loaded repositories.</span>';
    $$('#topicCloud .chip').forEach(b=>b.addEventListener('click',()=>{
      $('#repoSearch').value=b.dataset.tag;$('#topicFilter').value='';$('#typeFilter').value='all';
      state.repoPage=1;showView('repos');renderRepos();
      toast('Filtered repositories by tag: '+b.dataset.tag);}));
  }
  const o=originals(),n=o.length||1;
  const pct=f=>Math.round(o.filter(f).length/n*100);
  const rows=[['Has description',pct(r=>r.description)],['Has license',pct(r=>r.license)],
    ['Has homepage',pct(r=>r.homepage)],['Has topics',pct(r=>r.topics&&r.topics.length)],
    ['Not archived',pct(r=>!r.archived)]];
  $('#health').innerHTML=rows.map(([l,v])=>'<div class="bar-row"><span>'+l+'</span>'+
    '<span class="bar"><i style="width:'+v+'%"></i></span><strong>'+v+'%</strong></div>').join('')+
    '<p class="muted small">Open issues &amp; PRs across originals: '+fmt(totals(state.repos).issues)+'</p>';
  renderInsightsExtras();
}
function insightRow(r,right){
  return '<div class="mini"><div class="body"><button type="button" class="link-btn" data-repo="'+esc(r.full_name)+'"><strong>'+esc(r.name)+'</strong></button>'+
   '<span>'+esc(r.description||r.language||'Repository')+'</span></div><strong class="accent-num">'+esc(right)+'</strong></div>';}
function renderInsightsExtras(){
  if(!$('#activityChart'))return;
  const range=Number(($('#insightRange')||{}).value||90);
  const weekCount=range===30?5:13;
  const weeks=new Array(weekCount).fill(0),today=new Date();today.setUTCHours(0,0,0,0);
  let active=0;
  state.repos.forEach(r=>{if(!r.pushed_at)return;const age=Math.floor((today-new Date(r.pushed_at))/864e5);
    if(age>=0&&age<range){active++;weeks[weekCount-1-Math.floor(age/7)]++;}});
  const max=Math.max(...weeks,1),w=560,h=150,step=w/(weekCount-1);
  const pts=weeks.map((c,i)=>(i*step).toFixed(1)+','+(h-12-(c/max)*(h-34)).toFixed(1)).join(' ');
  $('#activityChart').innerHTML='<svg viewBox="0 0 '+w+' '+h+'" preserveAspectRatio="none" aria-hidden="true">'+
   '<polygon points="0,'+h+' '+pts+' '+w+','+h+'" fill="var(--accent)" opacity="0.16"></polygon>'+
   '<polyline points="'+pts+'" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></polyline>'+
   weeks.map((c,i)=>'<circle cx="'+(i*step)+'" cy="'+(h-12-(c/max)*(h-34))+'" r="3.5" fill="var(--accent2)"><title>'+c+' repositories pushed that week</title></circle>').join('')+'</svg>'+
   '<div class="pulse-foot"><span>'+range+' days ago</span><span>Repositories pushed per week</span><span>Today</span></div>';
  $('#bestWeek').textContent=fmt(Math.max(...weeks,0));
  $('#active90').textContent=fmt(active);
  const dayCounts={};state.repos.forEach(r=>{if(!r.pushed_at)return;
    const d=new Date(r.pushed_at);d.setUTCHours(0,0,0,0);
    const age=Math.round((today-d)/864e5);if(age>=0&&age<90)dayCounts[age]=(dayCounts[age]||0)+1;});
  let streak=0;const startAge=dayCounts[0]?0:dayCounts[1]?1:-1;
  if(startAge>=0)while(dayCounts[startAge+streak])streak++;
  $('#pushStreak').textContent=streak?streak+(streak===1?' day':' days'):'—';
  $('#pushStreakSub').textContent=streak?'Consecutive days with a repository last pushed (derived)':'No push streak in the last 90 days (derived)';
  const bestDay=Object.entries(dayCounts).sort((a,b)=>b[1]-a[1])[0];
  $('#mostActiveDay').textContent=bestDay?new Date(today-bestDay[0]*864e5).toLocaleDateString('en-CA',{month:'short',day:'numeric'}):'—';
  $('#mostActiveSub').textContent=bestDay?bestDay[1]+' repositories last pushed that day (derived)':'No pushes in the last 90 days';
  const topLang=langCounts()[0];
  $('#insightBannerText').textContent=topLang
    ?topLang[0]+' is '+Math.round(topLang[1]/(originals().length||1)*100)+'% of your original repositories ('+topLang[1]+' of '+fmt(originals().length)+').'
    :'No language data loaded yet.';
  const entries=langCounts(),total=originals().length||1;
  $('#langTrend').innerHTML=entries.slice(0,8).map(([l,c])=>
    '<button type="button" class="bar-row bar-btn" data-lang="'+esc(l==='Other'?'':l)+'"><span>'+esc(l)+'</span>'+
    '<span class="bar"><i style="width:'+Math.round(c/total*100)+'%;background:'+(LANG_COLORS[l]||'var(--accent)')+'"></i></span>'+
    '<strong>'+Math.round(c/total*100)+'%</strong></button>').join('')||'<p class="muted">No language data.</p>';
  $$('#langTrend .bar-btn').forEach(b=>b.addEventListener('click',()=>{
    $('#langFilter').value=b.dataset.lang;showView('repos');renderRepos();}));
  const recent=[...state.repos].sort((a,b)=>new Date(b.pushed_at)-new Date(a.pushed_at)).slice(0,6);
  $('#recentActive').innerHTML=recent.map(r=>insightRow(r,new Date(r.pushed_at).toLocaleDateString('en-CA',{month:'short',day:'numeric'}))).join('')||'<p class="muted">No repositories loaded.</p>';
  const leaders=[...originals()].sort((a,b)=>b.stargazers_count-a.stargazers_count).slice(0,6);
  $('#starLeaders').innerHTML=leaders.map(r=>insightRow(r,'\u2605 '+fmt(r.stargazers_count))).join('')||'<p class="muted">No repositories loaded.</p>';
  const largest=[...state.repos].sort((a,b)=>(b.size||0)-(a.size||0)).slice(0,6);
  $('#largestRepos').innerHTML=largest.map(r=>insightRow(r,fmt(r.size)+' KB')).join('')||'<p class="muted">No repositories loaded.</p>';
  ['recentActive','starLeaders','largestRepos'].forEach(id=>bindRepoCards($('#'+id)));
  const years={};originals().forEach(r=>{const y=new Date(r.created_at).getFullYear();if(y)years[y]=(years[y]||0)+1;});
  const yEntries=Object.entries(years).sort(),yMax=Math.max(...Object.values(years),1);
  $('#reposByYear').innerHTML=yEntries.map(([y,c])=>'<div class="bar-row"><span>'+esc(y)+'</span>'+
    '<span class="bar"><i style="width:'+Math.round(c/yMax*100)+'%"></i></span><strong>'+fmt(c)+'</strong></div>').join('')
    ||'<p class="muted">No creation dates loaded.</p>';
}
/* ---------- repos ---------- */
function savedRepos(){return store.get('ghx-saved',[]);}
function renderRepoFilters(){
  const langs=[...new Set(state.repos.map(r=>r.language).filter(Boolean))].sort();
  const cur=$('#langFilter').value;
  $('#langFilter').innerHTML='<option value="">Language</option>'+langs.map(l=>'<option>'+esc(l)+'</option>').join('');
  $('#langFilter').value=langs.includes(cur)?cur:'';
  const topics=[...new Set(state.repos.flatMap(r=>r.topics||[]))].sort();
  const curT=$('#topicFilter').value;
  $('#topicFilter').innerHTML='<option value="">All topics</option>'+topics.map(t=>'<option>'+esc(t)+'</option>').join('');
  $('#topicFilter').value=topics.includes(curT)?curT:'';
}
function filteredRepos(){
  const q=$('#repoSearch').value.trim().toLowerCase(),type=$('#typeFilter').value,
    lang=$('#langFilter').value,topic=$('#topicFilter').value,status=$('#statusFilter').value,
    lic=$('#licenseFilter').value,home=$('#homeFilter').value,saved=$('#savedOnly').checked,
    savedSet=new Set(savedRepos());
  let list=state.repos.filter(r=>{
    if(type==='original'&&r.fork)return false;
    if(type==='forks'&&!r.fork)return false;
    if(lang&&r.language!==lang)return false;
    if(topic&&!(r.topics||[]).includes(topic))return false;
    if(status==='archived'&&!r.archived)return false;
    if(status==='active'&&r.archived)return false;
    if(lic==='has'&&!r.license)return false;
    if(lic==='none'&&r.license)return false;
    if(home==='has'&&!r.homepage)return false;
    if(home==='none'&&r.homepage)return false;
    if(saved&&!savedSet.has(r.full_name))return false;
    if(q&&!(r.name+' '+(r.description||'')+' '+(r.topics||[]).join(' ')).toLowerCase().includes(q))return false;
    return true;});
  const sort=$('#sortSelect').value;
  const by={updated:(a,b)=>new Date(b.updated_at)-new Date(a.updated_at),
    pushed:(a,b)=>new Date(b.pushed_at)-new Date(a.pushed_at),
    stars:(a,b)=>b.stargazers_count-a.stargazers_count,
    forks:(a,b)=>b.forks_count-a.forks_count,
    watchers:(a,b)=>(b.watchers_count||0)-(a.watchers_count||0),
    issues:(a,b)=>b.open_issues_count-a.open_issues_count,
    size:(a,b)=>(b.size||0)-(a.size||0),
    created:(a,b)=>new Date(b.created_at)-new Date(a.created_at),
    name:(a,b)=>a.name.localeCompare(b.name)};
  return list.sort(by[sort]||by.updated);
}
function relTime(iso){const s=(Date.now()-new Date(iso))/1e3;
  if(s<3600)return Math.max(1,Math.round(s/60))+'m ago';
  if(s<86400)return Math.round(s/3600)+'h ago';
  if(s<86400*30)return Math.round(s/86400)+'d ago';
  return new Date(iso).toLocaleDateString('en-CA');}
function repoRow(r){
  const saved=savedRepos().includes(r.full_name);
  const owner=(r.full_name||'').split('/')[0];
  return '<article class="repo-row"><div class="body">'+
   '<button type="button" class="title" data-repo="'+esc(r.full_name)+'"><span class="owner">'+esc(owner)+' /</span> '+esc(r.name)+'</button>'+
   '<span class="pill">'+(r.archived?'Archived':r.fork?'Fork':'Public')+'</span>'+
   '<p>'+esc(r.description||'No description')+'</p><div class="repo-meta">'+
   (r.language?'<span><span class="dot" style="display:inline-block;background:'+(LANG_COLORS[r.language]||'#9aa0ae')+'"></span> '+esc(r.language)+'</span>':'')+
   '<span>★ '+fmt(r.stargazers_count)+'</span><span>⑂ '+fmt(r.forks_count)+'</span>'+
   '<span>Updated '+relTime(r.pushed_at||r.updated_at)+'</span>'+
   (r.topics||[]).slice(0,4).map(t=>'<span class="tag">'+esc(t)+'</span>').join('')+
   '</div></div><button type="button" class="save-btn" data-save="'+esc(r.full_name)+'" aria-pressed="'+saved+
   '" aria-label="'+(saved?'Remove from saved':'Save repository')+'" title="'+(saved?'Saved':'Save')+'">'+(saved?'★':'☆')+'</button></article>';
}
function bindRepoCards(root){
  root.querySelectorAll('[data-repo]').forEach(b=>b.addEventListener('click',()=>openRepo(b.dataset.repo)));
  root.querySelectorAll('[data-save]').forEach(b=>b.addEventListener('click',()=>{
    let s=savedRepos();const name=b.dataset.save;
    if(s.includes(name)){s=s.filter(x=>x!==name);toast('Removed from saved');}
    else{s.push(name);toast('Saved in this browser');}
    store.set('ghx-saved',s);renderRepos();}));}
function renderRepos(){
  const list=filteredRepos(),pageSize=8,pages=Math.max(1,Math.ceil(list.length/pageSize));
  if(state.repoPage>pages)state.repoPage=pages;
  const start=(state.repoPage-1)*pageSize,shown=list.slice(start,start+pageSize);
  $('#repoCount').textContent=list.length?('Showing '+(start+1)+'–'+(start+shown.length)+' of '+fmt(list.length)+
    (state.partial?' (partial — profile has more than 1,000 public repos)':'')):'No repositories match these filters.';
  $('#repoList').innerHTML=shown.length?shown.map(repoRow).join(''):'<p class="muted">No repositories match these filters.</p>';
  bindRepoCards($('#repoList'));
  const nums=[];for(let i=1;i<=pages;i++){if(i===1||i===pages||Math.abs(i-state.repoPage)<=1)nums.push(i);
    else if(nums[nums.length-1]!=='…')nums.push('…');}
  $('#repoPager').innerHTML='<button type="button" data-page="prev" '+(state.repoPage<=1?'disabled':'')+' aria-label="Previous page">‹</button>'+
    nums.map(n=>n==='…'?'<button type="button" disabled>…</button>'
      :'<button type="button" data-page="'+n+'" class="'+(n===state.repoPage?'active':'')+'">'+n+'</button>').join('')+
    '<button type="button" data-page="next" '+(state.repoPage>=pages?'disabled':'')+' aria-label="Next page">›</button>';
  $$('#repoPager button[data-page]').forEach(b=>b.addEventListener('click',()=>{
    state.repoPage=b.dataset.page==='prev'?state.repoPage-1:b.dataset.page==='next'?state.repoPage+1:Number(b.dataset.page);
    renderRepos();}));
  syncRepoChips();
}
function syncRepoChips(){
  const type=$('#typeFilter').value,archived=$('#statusFilter').value==='archived';
  $$('[data-repo-chip]').forEach(b=>b.classList.toggle('active',
    archived?b.dataset.repoChip==='archived':b.dataset.repoChip===type));
}
async function openRepo(full){
  const r=state.repos.find(x=>x.full_name===full)||(state.starred||[]).find(x=>x.full_name===full);
  const dlg=$('#repoDialog');$('#repoDialogTitle').textContent=full;
  $('#repoDialogBody').innerHTML='<p class="muted">Loading repository details…</p>';
  if(!dlg.open)dlg.showModal();
  let detail=r,contributors=[],commits=[],releases=[];
  if(FIXTURE){if(!detail)detail={name:full.split('/')[1]||full,full_name:full,description:'Sample repository opened inside the app.',
      stargazers_count:42,forks_count:3,watchers_count:40,open_issues_count:1,size:256,language:'JavaScript',
      license:{spdx_id:'MIT'},created_at:new Date().toISOString(),default_branch:'main',topics:['sample'],
      homepage:'',clone_url:'https://github.com/'+full+'.git'};
    contributors=[{login:'contributor1',contributions:42,avatar_url:''}];
    commits=[{sha:'abcdef1',commit:{message:'Sample commit',author:{date:new Date().toISOString()}}}];
    releases=[{tag_name:'v1.0.0',name:'Sample release',published_at:new Date().toISOString(),html_url:r?r.html_url:'#'}];}
  else{try{
    [detail,contributors,commits,releases]=await Promise.all([
      api('/repos/'+full),
      api('/repos/'+full+'/contributors?per_page=8').catch(()=>[]),
      api('/repos/'+full+'/commits?per_page=5').catch(()=>[]),
      api('/repos/'+full+'/releases?per_page=5').catch(()=>[])]);
  }catch(e){$('#repoDialogBody').innerHTML='<p class="muted">'+esc(e.message)+'</p>';return;}}
  const d=detail||r;if(!d){$('#repoDialogBody').innerHTML='<p class="muted">Repository not loaded.</p>';return;}
  $('#repoDialogBody').innerHTML='<p>'+esc(d.description||'No description')+'</p>'+
   '<div class="kv">'+
   '<div><span>Stars</span><strong>'+fmt(d.stargazers_count)+'</strong></div>'+
   '<div><span>Forks</span><strong>'+fmt(d.forks_count)+'</strong></div>'+
   '<div><span>Watchers</span><strong>'+fmt(d.watchers_count)+'</strong></div>'+
   '<div><span>Open issues &amp; PRs</span><strong>'+fmt(d.open_issues_count)+'</strong></div>'+
   '<div><span>Size</span><strong>'+fmt(d.size)+' KB</strong></div>'+
   '<div><span>Language</span><strong>'+esc(d.language||'—')+'</strong></div>'+
   '<div><span>License</span><strong>'+esc(d.license?(d.license.spdx_id||d.license.name):'None')+'</strong></div>'+
   '<div><span>Created</span><strong>'+new Date(d.created_at).toLocaleDateString('en-CA')+'</strong></div>'+
   '<div><span>Default branch</span><strong>'+esc(d.default_branch||'main')+'</strong></div>'+
   '<div><span>Topics</span><strong>'+esc((d.topics||[]).join(', ')||'—')+'</strong></div></div>'+
   '<div class="row gap wrap"><button class="btn primary" type="button" id="readmeBtn">Read README</button>'+
   (d.homepage?'<button class="btn" type="button" id="copyHome">Copy homepage URL</button>':'')+
   '<button class="btn" type="button" id="copyClone">Copy clone URL</button>'+
   '<button class="btn" type="button" id="repoLangBtn">Language breakdown</button></div>'+
   '<div id="readmeBox"></div><div id="repoLang" class="bars" style="margin-top:14px"></div>'+
   '<h4>Top contributors</h4><div class="mini-list">'+
   (contributors.length?contributors.map(c=>'<div class="mini"><img src="'+esc(avatarSrc(c.avatar_url,c.login))+'" alt="" width="34" height="34"><div class="body"><strong>'+esc(c.login)+'</strong><span>'+fmt(c.contributions)+' contributions</span></div></div>').join(''):'<p class="muted">No contributor data.</p>')+'</div>'+
   '<h4>Recent commits</h4><ul class="list">'+
   (commits.length?commits.map(c=>'<li><strong>'+esc((c.sha||'').slice(0,7))+'</strong> '+esc((c.commit.message||'').split('\n')[0])+' <span class="muted">· '+new Date(c.commit.author.date).toLocaleDateString('en-CA')+'</span></li>').join(''):'<li class="muted">No commits loaded.</li>')+'</ul>'+
   '<h4>Releases</h4><ul class="list">'+
   (releases.length?releases.map((x,i)=>'<li><button class="btn ghost" type="button" data-release="'+i+'">'+esc(x.tag_name)+'</button> '+esc(x.name||'')+' <span class="muted">· '+new Date(x.published_at).toLocaleDateString('en-CA')+'</span></li>').join(''):'<li class="muted">No releases.</li>')+'</ul>';
  $('#repoDialogBody').querySelectorAll('[data-release]').forEach(b=>b.addEventListener('click',()=>openRelease(releases[Number(b.dataset.release)])));
  $('#copyClone').addEventListener('click',()=>copyText(d.clone_url,'Clone URL copied'));
  const homeBtn=$('#copyHome');if(homeBtn)homeBtn.addEventListener('click',()=>copyText(d.homepage,'Homepage URL copied'));
  $('#readmeBtn').addEventListener('click',async()=>{
    const box=$('#readmeBox');box.innerHTML='<p class="muted">Loading README…</p>';
    try{let text;
      if(FIXTURE)text='# '+d.name+'\n\nSample README loaded inside the app.';
      else{const rm=await api('/repos/'+full+'/readme');
        text=decodeURIComponent(escape(atob((rm.content||'').replace(/\n/g,''))));}
      box.innerHTML='<h4>README</h4><pre class="code">'+esc(text)+'</pre>';
    }catch(e){box.innerHTML='<p class="muted">No README available for this repository.</p>';}});
  $('#repoLangBtn').addEventListener('click',async()=>{
    const box=$('#repoLang');box.innerHTML='<p class="muted">Loading languages…</p>';
    try{const langs=FIXTURE?{JavaScript:8200,CSS:4100,HTML:1600}:await api('/repos/'+full+'/languages');
      const total=Object.values(langs).reduce((a,b)=>a+b,0)||1;
      box.innerHTML=Object.entries(langs).sort((a,b)=>b[1]-a[1]).map(([l,v])=>
        '<div class="bar-row"><span>'+esc(l)+'</span><span class="bar"><i style="width:'+Math.round(v/total*100)+'%"></i></span><strong>'+Math.round(v/total*100)+'%</strong></div>').join('')
        ||'<p class="muted">No language data.</p>';
    }catch(e){box.innerHTML='<p class="muted">'+esc(e.message)+'</p>';}});
}
/* ---------- people / starred / discover ---------- */
async function loadPeople(tab){
  state.peopleTab=tab;state.peopleShown=30;
  $$('[data-people-tab]').forEach(b=>b.classList.toggle('active',b.dataset.peopleTab===tab));
  $('#peopleTitle').textContent={followers:'Followers',following:'Following',orgs:'Organizations',gists:'Public gists'}[tab];
  const box=$('#peopleList');box.innerHTML='<p class="muted">Loading…</p>';
  try{
    if(FIXTURE){const f=fixtureData(state.user);
      state.people.followers=f.followers;state.people.following=f.following;
      state.orgs=f.orgs;state.gists=f.gists;}
    else if(tab==='followers'&&!state.people.followers)state.people.followers=await apiPages('/users/'+state.user+'/followers',1);
    else if(tab==='following'&&!state.people.following)state.people.following=await apiPages('/users/'+state.user+'/following',1);
    else if(tab==='orgs'&&!state.orgs)state.orgs=await api('/users/'+state.user+'/orgs?per_page=100');
    else if(tab==='gists'&&!state.gists)state.gists=await apiPages('/users/'+state.user+'/gists',1);
  }catch(e){box.innerHTML='<p class="muted">'+esc(e.message)+'</p>';return;}
  if(tab==='orgs')$('#tabOrgs').textContent=fmt((state.orgs||[]).length);
  renderPeople();renderRail();
}
function peopleItems(){
  const tab=state.peopleTab,q=$('#peopleSearch').value.trim().toLowerCase();
  let items=tab==='orgs'?(state.orgs||[]):tab==='gists'?(state.gists||[]):(state.people[tab]||[]);
  if(q)items=items.filter(x=>JSON.stringify(x).toLowerCase().includes(q));
  return items;}
function renderPeople(){
  const tab=state.peopleTab,items=peopleItems(),shown=items.slice(0,state.peopleShown);
  const box=$('#peopleList');
  if(!shown.length){box.innerHTML='<p class="muted">Nothing to show here.</p>';$('#peopleMore').hidden=true;return;}
  if(tab==='gists'){box.innerHTML=shown.map(g=>'<article class="person"><div class="body"><strong>'+
    esc(g.description||'Untitled gist')+'</strong><span>'+esc(Object.keys(g.files||{}).join(', '))+
    ' · '+new Date(g.updated_at).toLocaleDateString('en-CA')+'</span></div>'+
    '<button class="btn" type="button" data-gist="'+esc(g.id)+'">Open</button></article>').join('');
    box.querySelectorAll('[data-gist]').forEach(b=>b.addEventListener('click',()=>openGist(b.dataset.gist)));}
  else{box.innerHTML=shown.map(u=>'<article class="person"><img src="'+esc(avatarSrc(u.avatar_url,u.login))+'" alt="" width="46" height="46">'+
    '<div class="body"><strong>'+esc(u.login)+'</strong><span>'+esc(u.description||u.type||'GitHub user')+'</span></div>'+
    (tab==='orgs'
      ?'<button class="btn" type="button" data-explore="'+esc(u.login)+'">Explore</button>'
      :'<button class="btn" type="button" data-explore="'+esc(u.login)+'">Explore</button>')+'</article>').join('');
    box.querySelectorAll('[data-explore]').forEach(b=>b.addEventListener('click',()=>loadProfile(b.dataset.explore)));}
  $('#peopleMore').hidden=items.length<=state.peopleShown;
}
function renderRail(){
  const f=state.people.followers||[];
  $('#railFollowers').innerHTML=f.length?f.slice(0,5).map(u=>'<div class="mini"><img src="'+esc(avatarSrc(u.avatar_url,u.login))+'" alt="" width="36" height="36"><div class="body"><strong>'+esc(u.login)+'</strong><span>GitHub user</span></div><button class="btn ghost" type="button" data-explore="'+esc(u.login)+'">Explore</button></div>').join('')
    :'<p class="muted small">No followers loaded.</p>';
  $('#railFollowers').querySelectorAll('[data-explore]').forEach(b=>b.addEventListener('click',()=>loadProfile(b.dataset.explore)));
  const o=state.orgs||[];
  $('#railOrgs').innerHTML=o.length?o.slice(0,5).map(x=>'<div class="mini"><img src="'+esc(avatarSrc(x.avatar_url,x.login))+'" alt="" width="36" height="36"><div class="body"><strong>'+esc(x.login)+'</strong><span>'+esc(x.description||'Organization')+'</span></div><button class="btn ghost" type="button" data-explore="'+esc(x.login)+'">Explore</button></div>').join('')
    :'<p class="muted small">No public organizations.</p>';
  $('#railOrgs').querySelectorAll('[data-explore]').forEach(b=>b.addEventListener('click',()=>loadProfile(b.dataset.explore)));
}
async function loadStarred(){
  if(state.starred){renderStarred();return;}
  const cached=cache.get(state.user+'-starred');if(cached){state.starred=cached;$('#tabStarred').textContent=state.starred.length>=100?'100+':fmt(state.starred.length);renderStarred();return;}
  $('#starredList').innerHTML='<p class="muted">Loading starred repositories…</p>';
  try{state.starred=FIXTURE?fixtureData(state.user).starred:await apiPages('/users/'+state.user+'/starred',1);}
  catch(e){$('#starredList').innerHTML='<p class="muted">'+esc(e.message)+'</p>';return;}
  cache.set(state.user+'-starred',state.starred);
  $('#tabStarred').textContent=state.starred.length>=100?'100+':fmt(state.starred.length);
  renderStarred();}
function renderStarred(){
  const q=$('#starredSearch').value.trim().toLowerCase();
  const list=(state.starred||[]).filter(r=>!q||(r.full_name+' '+(r.description||'')).toLowerCase().includes(q));
  const shown=list.slice(0,state.starredShown);
  $('#starredList').innerHTML=shown.length?shown.map(repoRow).join(''):'<p class="muted">No starred repositories match.</p>';
  bindRepoCards($('#starredList'));
  $('#starredMore').hidden=list.length<=state.starredShown;}
async function loadReleases(force){
  const box=$('#releaseList');box.innerHTML='<p class="muted">Loading releases…</p>';
  try{
    let rels=[];
    if(FIXTURE){rels=[{tag_name:'v2.0.0',name:'Sample release',repo:'project-1',published_at:new Date().toISOString(),html_url:'#'}];}
    else{const top=[...originals()].sort((a,b)=>b.stargazers_count-a.stargazers_count).slice(0,8);
      const all=await Promise.all(top.map(r=>api('/repos/'+r.full_name+'/releases?per_page=3')
        .then(list=>list.map(x=>({...x,repo:r.name}))).catch(()=>[])));
      rels=all.flat().sort((a,b)=>new Date(b.published_at)-new Date(a.published_at)).slice(0,15);}
    state.releases=rels;cache.set(state.user+'-releases',rels);
    box.innerHTML=rels.length?rels.map((x,i)=>'<div class="item"><strong>'+esc(x.repo)+'</strong> '+
      '<button class="btn ghost" type="button" data-release="'+i+'">'+esc(x.tag_name)+'</button> '+esc(x.name||'')+
      ' <span class="muted">· '+new Date(x.published_at).toLocaleDateString('en-CA')+'</span></div>').join('')
      :'<p class="muted">No releases found on top repositories.</p>';
    box.querySelectorAll('[data-release]').forEach(b=>b.addEventListener('click',()=>openRelease(state.releases[Number(b.dataset.release)])));
  }catch(e){box.innerHTML='<p class="muted">'+esc(e.message)+'</p>';}}
/* ---------- activity / bytes / search ---------- */
async function loadActivity(force){
  const box=$('#activityList');const cached=!force&&cache.get(state.user+'-activity');
  if(cached){state.activity=cached;state.activityShown=20;renderActivity();return;}
  box.innerHTML='<li class="muted">Loading activity…</li>';
  try{state.activity=FIXTURE
      ?[{type:'PushEvent',repo:{name:state.user+'/project-1'},created_at:new Date().toISOString()},
        {type:'WatchEvent',repo:{name:'example/project'},created_at:new Date(Date.now()-864e5).toISOString()}]
      :await apiPages('/users/'+state.user+'/events/public',1);cache.set(state.user+'-activity',state.activity);}
  catch(e){box.innerHTML='<li class="muted">'+esc(e.message)+'</li>';return;}
  state.activityShown=20;renderActivity();}
function renderActivity(){
  const f=$('#activityFilter').value;
  const list=state.activity.filter(e=>!f||e.type===f),shown=list.slice(0,state.activityShown);
  $('#activityList').innerHTML=shown.length?shown.map(e=>'<li><strong>'+esc(e.type.replace('Event',''))+'</strong> '+
    esc(e.repo?e.repo.name:'')+' <span class="muted">· '+new Date(e.created_at).toLocaleString('en-CA')+'</span></li>').join('')
    :'<li class="muted">No activity of this type in the loaded events.</li>';
  $('#activityMore').hidden=list.length<=state.activityShown;}
async function loadLangBytes(force){
  const box=$('#langBytes');const cached=!force&&cache.get(state.user+'-langbytes');
  if(cached){renderLangBytes(cached);return;}
  box.innerHTML='<p class="muted">Loading language bytes…</p>';
  try{let totalsMap={};
    if(FIXTURE)totalsMap={Python:52000,CSS:21000,JavaScript:18000,HTML:9000};
    else{const top=[...originals()].sort((a,b)=>b.stargazers_count-a.stargazers_count).slice(0,10);
      const all=await Promise.all(top.map(r=>api('/repos/'+r.full_name+'/languages').catch(()=>({}))));
      all.forEach(m=>Object.entries(m).forEach(([l,v])=>totalsMap[l]=(totalsMap[l]||0)+v));}
    cache.set(state.user+'-langbytes',totalsMap);renderLangBytes(totalsMap);
  }catch(e){box.innerHTML='<p class="muted">'+esc(e.message)+'</p>';}}
function renderLangBytes(totalsMap){
  const box=$('#langBytes'),total=Object.values(totalsMap).reduce((a,b)=>a+b,0)||1;
  box.innerHTML=Object.entries(totalsMap).sort((a,b)=>b[1]-a[1]).slice(0,12).map(([l,v])=>
    '<div class="bar-row"><span>'+esc(l)+'</span><span class="bar"><i style="width:'+Math.round(v/total*100)+'%"></i></span><strong>'+Math.round(v/total*100)+'%</strong></div>').join('')
    ||'<p class="muted">No language data.</p>';}
async function globalSearch(ev){
  ev.preventDefault();const q=$('#globalQuery').value.trim(),type=$('#globalType').value;
  const box=$('#globalResults');if(!q){toast('Type something to search');return;}
  box.innerHTML='<p class="muted">Searching GitHub…</p>';
  try{let items;
    if(FIXTURE)items=type==='users'?[{login:'example-user',avatar_url:'',html_url:'#'}]
      :[{full_name:'example/'+q.replace(/\s+/g,'-'),description:'Sample result',stargazers_count:42,html_url:'#'}];
    else{const data=await api('/search/'+type+'?q='+encodeURIComponent(q)+'&per_page=12');items=data.items||[];}
    box.innerHTML=items.length?items.map(x=>type==='users'
      ?'<div class="item"><strong>'+esc(x.login)+'</strong> <button class="btn ghost" type="button" data-explore="'+esc(x.login)+'">Explore</button></div>'
      :'<div class="item"><button class="btn ghost" type="button" data-open-repo="'+esc(x.full_name)+'"><strong>'+esc(x.full_name)+'</strong></button> '+
       esc(x.description||'')+' <span class="muted">★ '+fmt(x.stargazers_count)+'</span></div>').join('')
      :'<p class="muted">No results.</p>';
    box.querySelectorAll('[data-explore]').forEach(b=>b.addEventListener('click',()=>loadProfile(b.dataset.explore)));
    box.querySelectorAll('[data-open-repo]').forEach(b=>b.addEventListener('click',()=>openRepo(b.dataset.openRepo)));
  }catch(e){box.innerHTML='<p class="muted">'+esc(e.message)+'</p>';}}
async function loadTrending(force){
  const days=Number($('#trendDays').value),box=$('#trendResults');
  box.innerHTML='<p class="muted">Loading trending search…</p>';
  try{let items;
    if(FIXTURE)items=[{full_name:'example/trending-one',description:'Sample trending repository',stargazers_count:900,html_url:'#'},
      {full_name:'example/trending-two',description:'Another sample',stargazers_count:640,html_url:'#'}];
    else{const since=new Date(Date.now()-days*864e5).toISOString().slice(0,10);
      const data=await api('/search/repositories?q='+encodeURIComponent('created:>'+since)+'&sort=stars&order=desc&per_page=10');
      items=data.items||[];}
    const html=items.length?items.map((x,i)=>'<div class="item"><strong>'+(i+1)+'.</strong> '+
      '<button class="btn ghost" type="button" data-open-repo="'+esc(x.full_name)+'">'+esc(x.full_name)+'</button> '+
      esc(x.description||'')+' <span class="muted">★ '+fmt(x.stargazers_count)+'</span></div>').join('')
      :'<p class="muted">No trending results.</p>';
    box.innerHTML=html;
    box.querySelectorAll('[data-open-repo]').forEach(b=>b.addEventListener('click',()=>openRepo(b.dataset.openRepo)));
    $('#railTrend').innerHTML=items.slice(0,5).map((x,i)=>'<div class="mini"><div class="body"><strong>'+
      (i+1)+'. '+esc(x.full_name)+'</strong><span>★ '+fmt(x.stargazers_count)+'</span></div></div>').join('')
      ||'<p class="muted small">No results.</p>';
  }catch(e){box.innerHTML='<p class="muted">'+esc(e.message)+'</p>';}}
/* ---------- exports / share / compare ---------- */
function csvCell(v){let s=String(v??'');if(/^[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
function exportCsv(){
  const rows=[['name','full_name','description','language','stars','forks','watchers','open_issues_prs','fork','archived','license','homepage','topics','updated','url']];
  filteredRepos().forEach(r=>rows.push([r.name,r.full_name,r.description||'',r.language||'',r.stargazers_count,
    r.forks_count,r.watchers_count||0,r.open_issues_count,r.fork,r.archived,
    r.license?(r.license.spdx_id||''):'' ,r.homepage||'',(r.topics||[]).join(' '),r.updated_at,r.html_url]));
  download(state.user+'-repositories.csv',rows.map(r=>r.map(csvCell).join(',')).join('\n'),'text/csv');
  toast('CSV exported');}
function exportJson(){
  download(state.user+'-repositories.json',JSON.stringify(filteredRepos(),null,2),'application/json');
  toast('JSON exported');}
function summaryText(){const p=state.profile,t=totals(state.repos);
  return (p.name||p.login)+' (@'+p.login+') — '+fmt(p.public_repos)+' public repos, '+
   fmt(t.original)+' original, '+fmt(t.stars)+' stars, '+fmt(t.forks)+' forks, '+
   fmt(p.followers)+' followers. Top language: '+((langCounts()[0]||['—'])[0])+
   '. https://github.com/'+p.login;}
function sharePng(){
  const p=state.profile,t=totals(state.repos),c=document.createElement('canvas');
  c.width=1200;c.height=630;const x=c.getContext('2d');
  const g=x.createLinearGradient(0,0,1200,630);g.addColorStop(0,'#33365c');g.addColorStop(.6,'#565da8');g.addColorStop(1,'#7c86c9');
  x.fillStyle=g;x.fillRect(0,0,1200,630);x.fillStyle='#fff';x.textAlign='center';
  x.font='600 30px system-ui';x.fillText('GitHub Explorer',600,70);
  x.font='800 64px system-ui';x.fillText(p.name||p.login,600,210);
  x.font='32px system-ui';x.fillText('@'+p.login+(p.location?' · '+p.location:''),600,262);
  const stats=[[fmt(p.followers),'Followers'],[fmt(p.following),'Following'],[fmt(t.stars),'Stars'],[fmt(p.public_repos),'Repos']];
  stats.forEach(([v,l],i)=>{const cx=210+i*260;
    x.fillStyle='rgba(255,255,255,.14)';x.beginPath();x.roundRect(cx-105,340,210,130,22);x.fill();
    x.fillStyle='#fff';x.font='800 46px system-ui';x.fillText(v,cx,402);
    x.font='26px system-ui';x.fillText(l,cx,442);});
  x.font='28px system-ui';x.fillText('github.com/'+p.login,600,560);
  const a=document.createElement('a');a.download=p.login+'-share-card.png';a.href=c.toDataURL('image/png');a.click();
  toast('Share card PNG downloaded');}
async function compare(ev){
  ev.preventDefault();const other=$('#compareUser').value.trim();
  const box=$('#compareBody');if(!other){toast('Enter a username to compare');return;}
  box.innerHTML='<p class="muted">Loading comparison…</p>';
  try{let p2,repos2;
    if(FIXTURE){const f=fixtureData(other);p2=f.profile;repos2=f.repos.slice(0,20);}
    else{p2=await api('/users/'+encodeURIComponent(other));
      repos2=await apiPages('/users/'+encodeURIComponent(other)+'/repos?type=owner&sort=updated',10);}
    const a={p:state.profile,t:totals(state.repos)},b={p:p2,t:totals(repos2)};
    const langOf=repos=>{const m={};repos.filter(r=>!r.fork).forEach(r=>{const l=r.language||'Other';m[l]=(m[l]||0)+1;});
      return (Object.entries(m).sort((x,y)=>y[1]-x[1])[0]||['—'])[0];};
    const rows=[['Public repos',a.p.public_repos,b.p.public_repos],['Original repos',a.t.original,b.t.original],
      ['Total stars',a.t.stars,b.t.stars],['Total forks',a.t.forks,b.t.forks],
      ['Followers',a.p.followers,b.p.followers],['Following',a.p.following,b.p.following],
      ['Open issues & PRs',a.t.issues,b.t.issues]];
    box.innerHTML='<div class="kv"><div><span>Profile</span><strong>'+esc(a.p.login)+'</strong></div>'+
     '<div><span>Compared with</span><strong>'+esc(b.p.login)+'</strong></div>'+
     '<div><span>Top language</span><strong>'+esc(langOf(state.repos))+' vs '+esc(langOf(repos2))+'</strong></div></div>'+
     '<div class="compare-bars">'+rows.map(([l,v1,v2])=>{const max=Math.max(v1,v2,1);
       return '<div><div class="row" style="justify-content:space-between"><span>'+l+'</span><span>'+fmt(v1)+' vs '+fmt(v2)+'</span></div>'+
       '<div class="bar"><i style="width:'+Math.round(v1/max*100)+'%"></i></div>'+
       '<div class="bar" style="margin-top:4px;opacity:.55"><i style="width:'+Math.round(v2/max*100)+'%"></i></div></div>';}).join('')+'</div>';
  }catch(e){box.innerHTML='<p class="muted">'+esc(e.message)+'</p>';}}
/* ---------- saved views / recent ---------- */
function renderRecent(){
  const recent=store.get('ghx-recent',[]);
  $('#recentChips').innerHTML=recent.map(u=>'<button type="button" class="chip" data-recent="'+esc(u)+'">'+esc(u)+'</button>').join('');
  $$('#recentChips .chip').forEach(b=>b.addEventListener('click',()=>loadProfile(b.dataset.recent)));}
function currentView(){return{user:state.user,theme:document.documentElement.dataset.theme||'dark',
  accent:document.documentElement.dataset.accent||'periwinkle',
  filters:{q:$('#repoSearch').value,type:$('#typeFilter').value,sort:$('#sortSelect').value,
    lang:$('#langFilter').value,topic:$('#topicFilter').value,status:$('#statusFilter').value,
    lic:$('#licenseFilter').value,home:$('#homeFilter').value,saved:$('#savedOnly').checked},
  savedAt:new Date().toISOString()};}
function saveView(){
  const views=store.get('ghx-views',[]);views.unshift(currentView());
  store.set('ghx-views',views.slice(0,12));renderSavedViews();toast('View saved in this browser');}
function renderSavedViews(){
  const views=store.get('ghx-views',[]),box=$('#savedViews');
  box.innerHTML=views.length?views.map((v,i)=>'<div class="item row gap" style="justify-content:space-between">'+
    '<span><strong>'+esc(v.user)+'</strong> <span class="muted">· '+esc(v.theme)+' · '+esc(v.accent)+' · '+
    new Date(v.savedAt).toLocaleString('en-CA')+'</span></span><span class="row gap">'+
    '<button class="btn" type="button" data-apply-view="'+i+'">Apply</button>'+
    '<button class="btn ghost" type="button" data-delete-view="'+i+'">Delete</button></span></div>').join('')
    :'<p class="muted">No saved views yet.</p>';
  box.querySelectorAll('[data-apply-view]').forEach(b=>b.addEventListener('click',async()=>{
    const v=views[Number(b.dataset.applyView)];setTheme(v.theme);setAccent(v.accent);
    await loadProfile(v.user);
    const f=v.filters||{};$('#repoSearch').value=f.q||'';$('#typeFilter').value=f.type||'original';
    $('#sortSelect').value=f.sort||'updated';$('#langFilter').value=f.lang||'';
    $('#topicFilter').value=f.topic||'';$('#statusFilter').value=f.status||'';
    $('#licenseFilter').value=f.lic||'';$('#homeFilter').value=f.home||'';
    $('#savedOnly').checked=!!f.saved;state.repoPage=1;renderRepos();showView('repos');
    toast('Saved view applied');}));
  box.querySelectorAll('[data-delete-view]').forEach(b=>b.addEventListener('click',()=>{
    const list=store.get('ghx-views',[]);list.splice(Number(b.dataset.deleteView),1);
    store.set('ghx-views',list);renderSavedViews();toast('Saved view deleted');}));}
/* ---------- view switching / theme ---------- */
function showView(view,opts){
  opts=opts||{};
  $$('[data-panel]').forEach(p=>p.classList.toggle('active',p.dataset.panel===view));
  $$('.nav button,.mobile-nav button[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
  if(location.hash!=='#'+view)history.replaceState(null,'','#'+view);
  if(view==='starred')loadStarred();
  if(view==='people')loadPeople(opts.people||state.peopleTab||'followers');
  if(view==='discover'&&opts.discover==='releases')loadReleases();
  window.scrollTo({top:0,behavior:'smooth'});}
function setTheme(theme){
  document.documentElement.dataset.theme=theme;store.set('ghx-theme',theme);
  $('#lightBtn').classList.toggle('active',theme==='light');
  $('#darkBtn').classList.toggle('active',theme==='dark');
  document.querySelector('meta[name=theme-color]').content=theme==='light'?'#eceef2':'#17181c';}
function setAccent(accent){
  document.documentElement.dataset.accent=accent;store.set('ghx-accent',accent);
  $('#accentSelect').value=accent;}
function setDensity(density){
  document.documentElement.dataset.density=density;store.set('ghx-density',density);
  $('#densityBtn').textContent=density==='compact'?'Comfortable':'Compact';
  $('#densityBtn').setAttribute('aria-pressed',density==='compact');}
/* ---------- auto-load everything (cached, quota-aware) ---------- */
function autoLoadExtras(){
  const user=state.user;
  const jobs=[loadActivity(),loadLangBytes(),loadReleases(),loadTrending(),loadStarred(),
    loadPeople(state.peopleTab||'followers')];
  Promise.allSettled(jobs).then(()=>{
    if(state.user===user)setStatus('Loaded '+fmt(state.repos.length)+' public repositories for '+state.profile.login+' · activity, languages, releases, starred and trending auto-loaded.');
  });
}
/* ---------- load profile ---------- */
async function loadProfile(user){
  user=(user||'').trim();if(!user){toast('Enter a GitHub username');return;}
  state.user=user;state.starred=null;state.people={};state.orgs=null;state.gists=null;
  state.activity=[];state.repoShown=30;state.starredShown=30;
  $('#userInput').value=user;setStatus('Loading public profile for '+user+'…');
  const url=new URL(location.href);url.searchParams.set('user',user);
  history.replaceState(null,'',url);
  try{
    if(FIXTURE){const f=fixtureData(user);state.profile=f.profile;state.repos=f.repos;
      state.people.followers=f.followers;state.orgs=f.orgs;state.partial=false;}
    else{state.profile=await api('/users/'+encodeURIComponent(user));
      const repoPath=state.profile.type==='Organization'
        ?'/orgs/'+encodeURIComponent(user)+'/repos?type=public&sort=updated'
        :'/users/'+encodeURIComponent(user)+'/repos?type=owner&sort=updated';
      state.repos=await apiPages(repoPath,10);
      state.partial=state.profile.public_repos>state.repos.length;
      apiPages('/users/'+encodeURIComponent(user)+'/followers',1)
        .then(f=>{state.people.followers=f;renderRail();}).catch(()=>{});
      api('/users/'+encodeURIComponent(user)+'/orgs?per_page=100')
        .then(o=>{state.orgs=o;$('#tabOrgs').textContent=fmt(o.length);renderRail();}).catch(()=>{});}
    renderProfile();renderRail();
    $('#activityList').innerHTML='<li class="muted">Auto-loading recent activity…</li>';
    $('#langBytes').innerHTML='<p class="muted">Auto-loading language bytes…</p>';
    autoLoadExtras();
    const recent=[user,...store.get('ghx-recent',[]).filter(u=>u.toLowerCase()!==user.toLowerCase())].slice(0,6);
    store.set('ghx-recent',recent);renderRecent();
    setStatus('Loaded '+fmt(state.repos.length)+' public repositories for '+state.profile.login+
      (state.partial?' (partial — first 1,000)':'')+'.');
  }catch(e){setStatus(e.message,true);toast(e.message);}
}
/* ---------- wiring ---------- */
function init(){
  if(FIXTURE)$('#fixtureBanner').hidden=false;
  setTheme(document.documentElement.dataset.theme||'dark');
  setAccent(document.documentElement.dataset.accent||'periwinkle');
  setDensity(document.documentElement.dataset.density||'comfortable');
  renderRecent();renderSavedViews();
  $('#searchForm').addEventListener('submit',e=>{e.preventDefault();loadProfile($('#userInput').value);});
  $('#refreshBtn').addEventListener('click',()=>loadProfile(state.user));
  $('#viewProfile').addEventListener('click',openProfileDetail);
  $('#sideUser').addEventListener('click',()=>showView('profile'));
  $('#topAvatarBtn').addEventListener('click',()=>showView('profile'));
  $('#shareCardBtn').addEventListener('click',()=>showView('profile'));
  $('#bellBtn').addEventListener('click',()=>showView('insights'));
  $('#themeBtn').addEventListener('click',()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark'));
  $('#settingsBtn').addEventListener('click',()=>$('#settingsDialog').showModal());
  $('#settingsClose').addEventListener('click',()=>$('#settingsDialog').close());
  const openPalette=()=>{$('#paletteDialog').showModal();setTimeout(()=>$('#paletteInput').focus(),30);};
  $('#paletteBtn').addEventListener('click',openPalette);
  $('#topSearch').addEventListener('click',openPalette);
  $('#paletteClose').addEventListener('click',()=>$('#paletteDialog').close());
  $$('[data-palette-view]').forEach(b=>b.addEventListener('click',()=>{
    $('#paletteDialog').close();showView(b.dataset.paletteView);}));
  $('#paletteCsv').addEventListener('click',()=>{$('#paletteDialog').close();exportCsv();});
  $('#paletteCopy').addEventListener('click',()=>{$('#paletteDialog').close();
    copyText(location.origin+location.pathname+'?user='+encodeURIComponent(state.user)+'#insights','Profile link copied');});
  $('#paletteTheme').addEventListener('click',()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark'));
  $('#paletteForm').addEventListener('submit',e=>{e.preventDefault();
    const q=$('#paletteInput').value.trim();if(!q)return;$('#paletteDialog').close();
    $('#globalQuery').value=q;showView('discover');globalSearch(new Event('submit'));});
  $('#shareCopy2').addEventListener('click',()=>copyText(location.origin+location.pathname+'?user='+encodeURIComponent(state.user)+'#insights','Profile link copied'));
  $('#sharePng2').addEventListener('click',sharePng);
  $('#insightRange').addEventListener('change',renderInsightsExtras);
  $('#insightBanner').addEventListener('click',()=>{const top=langCounts()[0];
    if(top){$('#langFilter').value=top[0]==='Other'?'':top[0];state.repoPage=1;showView('repos');renderRepos();}});
  $$('[data-repo-chip]').forEach(b=>b.addEventListener('click',()=>{
    if(b.dataset.repoChip==='archived'){$('#statusFilter').value='archived';$('#typeFilter').value='all';}
    else{$('#statusFilter').value='';$('#typeFilter').value=b.dataset.repoChip;}
    state.repoPage=1;renderRepos();}));
  const profileLink=()=>location.origin+location.pathname+'?user='+encodeURIComponent(state.user)+'#insights';
  $('#copyLink').addEventListener('click',()=>copyText(profileLink(),'Profile link copied'));
  $('#shareCopy').addEventListener('click',()=>copyText(profileLink(),'Profile link copied'));
  $('#shareEmbed').addEventListener('click',()=>copyText(
    '[GitHub Explorer — '+state.user+']('+profileLink()+')','Embed markdown copied'));
  $('#sharePng').addEventListener('click',sharePng);
  $('#exportCsv').addEventListener('click',exportCsv);
  $('#exportJson').addEventListener('click',exportJson);
  $('#copySummary').addEventListener('click',()=>copyText(summaryText(),'Summary copied'));
  $('#compareBtn').addEventListener('click',()=>$('#compareDialog').showModal());
  $('#compareClose').addEventListener('click',()=>$('#compareDialog').close());
  $('#compareForm').addEventListener('submit',compare);
  $('#repoClose').addEventListener('click',()=>$('#repoDialog').close());
  $$('.nav button,.mobile-nav button[data-view]').forEach(b=>b.addEventListener('click',()=>
    showView(b.dataset.view,{people:b.dataset.people,discover:b.dataset.discover})));
  $$('[data-goto]').forEach(b=>b.addEventListener('click',()=>
    showView(b.dataset.goto,{people:b.dataset.people})));
  $$('[data-people-tab]').forEach(b=>b.addEventListener('click',()=>loadPeople(b.dataset.peopleTab)));
  $('#peopleSearch').addEventListener('input',()=>{state.peopleShown=30;renderPeople();});
  $('#peopleMore').addEventListener('click',()=>{state.peopleShown+=30;renderPeople();});
  $('#starredSearch').addEventListener('input',()=>{state.starredShown=30;renderStarred();});
  $('#starredMore').addEventListener('click',()=>{state.starredShown+=30;renderStarred();});
  ['repoSearch','typeFilter','sortSelect','langFilter','topicFilter','statusFilter','licenseFilter','homeFilter','savedOnly']
    .forEach(id=>$('#'+id).addEventListener('input',()=>{state.repoPage=1;renderRepos();}));
  $('#clearFilters').addEventListener('click',()=>{
    $('#repoSearch').value='';$('#typeFilter').value='original';$('#sortSelect').value='pushed';
    $('#langFilter').value='';$('#topicFilter').value='';$('#statusFilter').value='';
    $('#licenseFilter').value='';$('#homeFilter').value='';$('#savedOnly').checked=false;
    state.repoPage=1;renderRepos();toast('Filters cleared');});
  $('#saveViewBtn').addEventListener('click',saveView);
  $('#saveViewBtn2').addEventListener('click',saveView);
  $('#activityBtn').addEventListener('click',()=>loadActivity(true));
  $('#activityFilter').addEventListener('change',()=>{if(state.activity.length)renderActivity();else loadActivity();});
  $('#activityMore').addEventListener('click',()=>{state.activityShown+=20;renderActivity();});
  $('#langBytesBtn').addEventListener('click',()=>loadLangBytes(true));
  $('#releasesBtn').addEventListener('click',()=>loadReleases(true));
  $('#globalForm').addEventListener('submit',globalSearch);
  $('#trendBtn').addEventListener('click',()=>loadTrending(true));
  $('#lightBtn').addEventListener('click',()=>setTheme('light'));
  $('#darkBtn').addEventListener('click',()=>setTheme('dark'));
  $('#accentSelect').addEventListener('change',e=>setAccent(e.target.value));
  $('#densityBtn').addEventListener('click',()=>
    setDensity(document.documentElement.dataset.density==='compact'?'comfortable':'compact'));
  $('#apiLimitBtn').addEventListener('click',async()=>{
    const box=$('#apiLimit');box.textContent='Checking…';
    try{if(FIXTURE){box.textContent='Demo fixture — no API calls used.';return;}
      const d=await api('/rate_limit');const c=d.resources.core;
      box.textContent=c.remaining+' of '+c.limit+' core requests left · resets '+
        new Date(c.reset*1000).toLocaleTimeString('en-CA');
    }catch(e){box.textContent=e.message;}});
  document.addEventListener('keydown',e=>{
    if(e.target.matches('input,select,textarea'))return;
    if(e.key==='/'){e.preventDefault();$('#userInput').focus();$('#userInput').select();}
    if(e.key.toLowerCase()==='t')setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');});
  document.addEventListener('keydown',e=>{
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();
      if(!$('#paletteDialog').open)$('#paletteDialog').showModal();}
    if(e.metaKey||e.ctrlKey){const views={1:'overview',2:'repos',3:'insights'};
      if(views[e.key]){e.preventDefault();$('#paletteDialog').close();showView(views[e.key]);}}});
  let installPrompt=null;
  addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('#installBtn').hidden=false;});
  $('#installBtn').addEventListener('click',async()=>{if(!installPrompt)return;
    installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$('#installBtn').hidden=true;});
  if('serviceWorker' in navigator&&location.protocol.startsWith('http'))
    navigator.serviceWorker.register('sw.js').catch(()=>{});
  const start=(location.hash||'').replace('#','');
  loadProfile(state.user).then(()=>{
    if(['overview','insights','repos','starred','people','discover','profile'].includes(start))showView(start);});
}
document.addEventListener('DOMContentLoaded',init);
