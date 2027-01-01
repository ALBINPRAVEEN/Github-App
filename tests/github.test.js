import test from 'node:test';import assert from 'node:assert';
import fs from 'node:fs';import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'..');
const html=fs.readFileSync(path.join(root,'site/index.html'),'utf8');
const css=fs.readFileSync(path.join(root,'site/styles.css'),'utf8');
const js=fs.readFileSync(path.join(root,'site/app.js'),'utf8');
test('every button id in HTML is wired in JS or is a nav/tab control',()=>{
  const ids=[...html.matchAll(/<button[^>]+id="([^"]+)"/g)].map(m=>m[1]);
  assert.ok(ids.length>20);
  for(const id of ids)assert.ok(js.includes("$('#"+id+"')"),'unwired button #'+id);
});
test('all views and feature panels exist',()=>{
  for(const v of ['overview','insights','repos','starred','people','discover','profile'])
    assert.ok(html.includes('data-panel="'+v+'"'),v);
  for(const id of ['pulseGrid','langList','topRepos','paletteDialog','settingsDialog','repoPager','pushStreak','mostActiveDay','insightBanner','shareCardBtn','topicCloud','health','langBytes',
    'activityList','repoList','starredList','peopleList','globalResults','trendResults',
    'releaseList','savedViews','sharePng','compareDialog','repoDialog'])
    assert.ok(html.includes('id="'+id+'"'),id);
});
test('old purple theme with matching light theme on current UI',()=>{
  assert.ok(css.includes('--bg:#101526'));assert.ok(css.includes('--panel:#1c2539'));
  assert.ok(css.includes('--accent:#7c5cff'));assert.ok(css.includes('#b8a7ff'));assert.ok(css.includes('#ecf1ff'));assert.ok(css.includes('--bg:#eef1fb'));assert.ok(!css.includes('#12131A'));assert.ok(!css.includes('#8B7CFF'));
  assert.ok(css.includes('html[data-theme="light"]'));
  assert.ok(css.includes('prefers-reduced-motion'));
  for(const bp of ['1280px','900px','480px'])assert.ok(css.includes(bp),bp);
});
test('honest limits and no fake contribution claims',()=>{
  assert.ok(html.includes('not</strong> a GitHub contribution calendar'));
  assert.ok(html.includes('no official trending API'));
  assert.ok(!/Top 1%|PRO Analytics|Upgrade to Pro/.test(html+js));
});
test('api features present',()=>{
  for(const s of ['/followers','/following','/orgs','/gists','/starred','/releases',
    '/languages','/events/public','/search/','/rate_limit','/contributors','/commits'])
    assert.ok(js.includes(s),s);
});
test('exports escape csv formulas',()=>{assert.ok(js.includes("if(/^[=+\\-@]/"));});
test('no redirects to GitHub — everything in app',()=>{
  assert.ok(!html.includes('target="_blank"'));assert.ok(!js.includes('target="_blank"'));
  assert.ok(!/href="https:\/\/github\.com/.test(html+js));
  for(const s of ['openProfileDetail','openGist','openRelease','readmeBtn'])assert.ok(js.includes(s),s);
});

test('insights auto-load and derived topics, mobile nav',()=>{
  for(const s of ['autoLoadExtras','loadActivity()','loadLangBytes()','loadReleases()','loadTrending()','loadStarred()','derivedTags','renderInsightsExtras','activityChart','langTrend','recentActive','starLeaders','largestRepos','reposByYear'])
    assert.ok(js.includes(s)||html.includes(s),s);
  assert.ok(!html.includes('Not loaded yet'));
  assert.ok(html.includes('mobile-nav'));
  assert.ok(html.includes('data-view="profile"'));
  for(const s of ['paletteDialog','data-repo-chip','repoPager','pushStreak','derived','insightBanner','syncRepoChips'])
    assert.ok(js.includes(s)||html.includes(s),s);
  assert.ok(!/12 days|14 pusday|grew 18%|\+12 this month/.test(html+js));
});
