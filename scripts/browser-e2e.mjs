import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { accessSync, constants as fsConstants, statSync } from 'node:fs';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve } from 'node:path';

const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:3000');
if (process.env.ORVANTA_BROWSER_E2E_CONFIRM !== 'YES') throw new Error('Set ORVANTA_BROWSER_E2E_CONFIRM=YES to run disposable browser tests.');
if (!['127.0.0.1', 'localhost', '::1'].includes(base.hostname) || !['http:', 'https:'].includes(base.protocol)) {
  throw new Error('Browser E2E is restricted to a loopback test server.');
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitFor(check, label, timeout = 12_000) {
  const until = Date.now() + timeout;
  let lastError;
  while (Date.now() < until) {
    try {
      if (await check()) return;
      lastError = undefined;
    } catch (error) {
      lastError = error;
    }
    await sleep(150);
  }
  const detail = lastError instanceof Error ? ': ' + lastError.message : '';
  throw new Error('Timed out waiting for ' + label + detail, lastError ? { cause: lastError } : undefined);
}
const CHROME_NAMES = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome'];
function isExecutableFile(path) {
  try {
    accessSync(path, fsConstants.X_OK);
    return statSync(path).isFile();
  } catch {
    return false;
  }
}
// Finds the browser without running another program, and only ever starts a binary with a known Chrome/Chromium name.
function chromePath() {
  const configured = process.env.CHROME_BIN;
  if (configured) {
    const name = basename(configured);
    if (!isAbsolute(configured) || !CHROME_NAMES.includes(name)) {
      throw new Error('CHROME_BIN must be an absolute path to a binary named ' + CHROME_NAMES.join(', ') + '.');
    }
    const path = join(resolve(dirname(configured)), CHROME_NAMES[CHROME_NAMES.indexOf(name)]);
    if (!isExecutableFile(path)) throw new Error('CHROME_BIN is not an executable file.');
    return path;
  }
  for (const dir of String(process.env.PATH || '').split(delimiter).filter((entry) => isAbsolute(entry))) {
    for (const name of CHROME_NAMES) {
      const path = join(dir, name);
      if (isExecutableFile(path)) return path;
    }
  }
  throw new Error('Chrome/Chromium not found. Set CHROME_BIN.');
}
// Report and screenshot files stay inside the directory the script runs from (CI uses artifacts/).
function outputPath(value, label) {
  const root = resolve('.');
  const path = resolve(root, String(value));
  const inside = relative(root, path);
  if (!inside || inside.startsWith('..') || isAbsolute(inside)) {
    throw new Error(label + ' must be a file path inside ' + root + '.');
  }
  return path;
}
const DEVTOOLS_PORT = 9222;
// Only the DevTools endpoint of the browser this script started, on loopback.
function devtoolsSocketUrl(value) {
  const url = new URL(String(value));
  if (url.protocol !== 'ws:' || url.hostname !== '127.0.0.1' || url.port !== String(DEVTOOLS_PORT) || !url.pathname.startsWith('/devtools/') || url.username || url.password || url.search || url.hash) {
    throw new Error('Unexpected DevTools WebSocket address.');
  }
  return url.href;
}

const profile = await mkdtemp(join(tmpdir(), 'orvanta-e2e-'));
const browser = spawn(chromePath(), [
  '--headless=new', '--disable-gpu', '--disable-dev-shm-usage',
  '--no-first-run', '--no-default-browser-check', '--no-proxy-server', '--proxy-bypass-list=*',
  '--remote-debugging-port=' + DEVTOOLS_PORT, '--remote-debugging-address=127.0.0.1', '--user-data-dir=' + profile, 'about:blank'
], { stdio: ['ignore', 'pipe', 'pipe'] });
let output = '';
let socket;
let failure;
let screenshotSaved = false;
const errors = [];
const steps = [];
const panelScreenshots = [];
const startedAt = Date.now();
const runId = Date.now().toString(36) + randomBytes(2).toString('hex');
const username = ('browser_e2e_' + runId).slice(0, 24);
const email = username + '@example.test';
const record = (name, extra = {}) => steps.push({ name, status: 'PASS', ...extra });
let command;
let waitEvent;
let captureScreenshot;
let captureDesktopScreenshot;
let browserCoverageStarted=false;
const browserCoverageSnapshots=[];

try {
  for (const stream of [browser.stdout, browser.stderr]) {
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => { output += chunk; });
  }
  const port = DEVTOOLS_PORT;
  try {
    await waitFor(async () => {
      if (browser.exitCode !== null) throw new Error('Chrome exited before DevTools was ready: ' + output.slice(-3000));
      const response = await fetch('http://127.0.0.1:' + port + '/json/version');
      if (!response.ok) return false;
      const details = await response.json();
      return typeof details.webSocketDebuggerUrl === 'string' && details.webSocketDebuggerUrl.length > 0;
    }, 'Chromium DevTools HTTP endpoint', 20_000);
  } catch (error) {
    throw new Error(error.message + '; Chrome output: ' + (output.slice(-3000) || '(no stdout/stderr)'));
  }
  const targetResponse = await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' });
  if (!targetResponse.ok) throw new Error('Unable to create Chromium tab (HTTP ' + targetResponse.status + ').');
  const target = await targetResponse.json();
  socket = new WebSocket(devtoolsSocketUrl(target.webSocketDebuggerUrl));
  const pending = new Map();
  const listeners = new Map();
  let commandId = 0;
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(new Error('DevTools WebSocket connection failed.')), { once: true });
  });
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.method) {
      for (const callback of listeners.get(message.method) || []) callback(message.params || {});
    } else if (pending.has(message.id)) {
      const item = pending.get(message.id);
      pending.delete(message.id);
      clearTimeout(item.timer);
      if (message.error) item.reject(new Error(item.method + ': ' + message.error.message));
      else item.resolve(message.result || {});
    }
  });
  command = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++commandId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('DevTools command timed out: ' + method)); }, 15_000);
    pending.set(id, { resolve, reject, timer, method });
    socket.send(JSON.stringify({ id, method, params }));
  });
  waitEvent = (name) => new Promise((resolve, reject) => {
    const callbacks = listeners.get(name) || [];
    const callback = (params) => {
      clearTimeout(timer);
      listeners.set(name, callbacks.filter((item) => item !== callback));
      resolve(params);
    };
    const timer = setTimeout(() => {
      listeners.set(name, callbacks.filter((item) => item !== callback));
      reject(new Error('Timed out waiting for browser event ' + name));
    }, 15_000);
    callbacks.push(callback);
    listeners.set(name, callbacks);
  });
  const on = (name, callback) => listeners.set(name, [...(listeners.get(name) || []), callback]);
  const evaluate = async (expression) => {
    const result = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result?.value;
  };
  const visible = (selector) => evaluate('(() => { const e=document.querySelector(' + JSON.stringify(selector) + '); return !!e && !e.classList.contains("hidden") && getComputedStyle(e).display!=="none"; })()');
  const click = async (selector) => {
    const clicked = await evaluate('(() => { const e=document.querySelector(' + JSON.stringify(selector) + '); if(!e) return false; e.click(); return true; })()');
    if (!clicked) throw new Error('Missing browser control: ' + selector);
  };
  const fill = async (selector, value) => {
    const filled = await evaluate('(() => { const e=document.querySelector(' + JSON.stringify(selector) + '); if(!e) return false; e.value=' + JSON.stringify(value) + '; e.dispatchEvent(new Event("input",{bubbles:true})); e.dispatchEvent(new Event("change",{bubbles:true})); return true; })()');
    if (!filled) throw new Error('Missing browser field: ' + selector);
  };
  on('Runtime.exceptionThrown', ({ exceptionDetails }) => errors.push(exceptionDetails?.exception?.description || exceptionDetails?.text || 'Uncaught browser exception'));
  await command('Page.enable');
  await command('Runtime.enable');
  await command('Network.enable');
  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  if(process.env.BROWSER_COVERAGE_PATH){
    await command('Profiler.enable');
    await command('Profiler.startPreciseCoverage',{callCount:true,detailed:true});
    browserCoverageStarted=true;
  }
  const saveScreenshot = async (rawPath, label) => {
    if (!rawPath) return false;
    const shot = await command('Page.captureScreenshot', { format: 'png', fromSurface: true });
    const path = outputPath(rawPath, label);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, Buffer.from(shot.data, 'base64'), { mode: 0o600 });
    return true;
  };
  captureDesktopScreenshot = async () => {
    await saveScreenshot(process.env.DESKTOP_SCREENSHOT_PATH, 'DESKTOP_SCREENSHOT_PATH');
  };
  captureScreenshot = async () => {
    if (await saveScreenshot(process.env.SCREENSHOT_PATH, 'SCREENSHOT_PATH')) screenshotSaved = true;
  };
  const capturePanelScreenshot = async (viewport, tab) => {
    if (!process.env.PANEL_SCREENSHOT_DIR) return;
    const filename = viewport + '-' + tab + '.png';
    await saveScreenshot(join(process.env.PANEL_SCREENSHOT_DIR, filename), 'PANEL_SCREENSHOT_DIR');
    panelScreenshots.push(filename);
  };
  const captureGalaxyMapScreenshot = async (viewport) => {
    await waitFor(async () => evaluate('Boolean(document.querySelector("#galaxySystems .galaxy-map-svg .galaxy-map-point"))'), 'nearby galaxy map points');
    const metrics = await evaluate('(() => { const card=document.querySelector("#galaxySystems .galaxy-map-card"); const svg=card?.querySelector(".galaxy-map-svg"); const targets=Array.from(svg?.querySelectorAll(".galaxy-map-touch-target[role=button]")||[]).map(target=>target.getBoundingClientRect()); const overlappingTargets=targets.some((a,index)=>targets.slice(index+1).some(b=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)); return { present:Boolean(card&&svg), points:svg?.querySelectorAll(".galaxy-map-point").length||0, interactivePoints:svg?.querySelectorAll(".galaxy-map-point--interactive[data-galaxy-jump]").length||0, touchTargets:targets.length, minTouchWidth:targets.length?Math.min(...targets.map(rect=>rect.width)):0, minTouchHeight:targets.length?Math.min(...targets.map(rect=>rect.height)):0, overlappingTargets, coarsePointer:matchMedia("(pointer: coarse)").matches, width:svg?.getBoundingClientRect().width||0 }; })()');
    if (!metrics.present || metrics.points < 1 || metrics.interactivePoints < 1 || metrics.width < 280) {
      throw new Error('Nearby galaxy map did not render interactive coordinate points at a usable width: ' + JSON.stringify(metrics));
    }
    if (metrics.coarsePointer && (metrics.touchTargets < 1 || metrics.minTouchWidth < 44 || metrics.minTouchHeight < 44 || metrics.overlappingTargets)) {
      throw new Error('Mobile galaxy map markers must provide >=44px non-overlapping touch targets: ' + JSON.stringify(metrics));
    }
    await evaluate('document.querySelector("#galaxySystems .galaxy-map-card")?.scrollIntoView({block:"center",inline:"nearest"})');
    await sleep(120);
    await capturePanelScreenshot(viewport, 'galaxy-map');
    const navigation = await evaluate('(() => { const point=document.querySelector("#galaxySystems .galaxy-map-point--interactive[data-galaxy-jump]"); if(!point)return {available:false,targetFound:false}; const coordinates=point.getAttribute("data-galaxy-jump"); const target=Array.from(document.querySelectorAll("#galaxySystems .system-card")).find(card=>card.dataset.systemCoordinates===coordinates); point.dispatchEvent(new MouseEvent("click",{bubbles:true,cancelable:true,view:window})); return {available:true,coordinates,targetFound:Boolean(target)}; })()');
    if (!navigation.available || !navigation.targetFound) {
      throw new Error('Galaxy map point is not connected to a populated system card: ' + JSON.stringify(navigation));
    }
    const cardVisibleCheck='(() => { const card=document.querySelector("#galaxySystems .system-card.is-map-target"); const rect=card?.getBoundingClientRect(); return Boolean(rect&&rect.top<window.innerHeight&&rect.bottom>0); })()';
    await waitFor(async () => evaluate(cardVisibleCheck), 'map-selected system card to enter the viewport');
    const targetVisible = await evaluate(cardVisibleCheck);
    if (!targetVisible) throw new Error('Selecting a galaxy point did not bring its system card into view.');
    record(viewport + ': populated galaxy map point navigates to its corresponding system card', {...metrics,...navigation,targetVisible});
    await evaluate('window.scrollTo(0,0)');
  };
  const captureSectorAtlasScreenshot = async (viewport) => {
    await waitFor(async () => evaluate('document.querySelectorAll("#sectorCards .sector-atlas-grid .sector-atlas-cell").length === 9'), 'nine Haven Reach atlas sectors');
    const metrics = await evaluate('(() => { const card=document.querySelector("#sectorCards .sector-atlas-card"); const grid=card?.querySelector(".sector-atlas-grid"); const buttons=Array.from(grid?.querySelectorAll(".sector-atlas-jump[data-sector-jump]")||[]).map(button=>button.getBoundingClientRect()); return { present:Boolean(card&&grid), cells:grid?.querySelectorAll(".sector-atlas-cell").length||0, jumpButtons:buttons.length, minButtonWidth:buttons.length?Math.min(...buttons.map(rect=>rect.width)):0, minButtonHeight:buttons.length?Math.min(...buttons.map(rect=>rect.height)):0, width:grid?.getBoundingClientRect().width||0 }; })()');
    if (!metrics.present || metrics.cells !== 9 || metrics.jumpButtons !== 9 || metrics.minButtonWidth < 44 || metrics.minButtonHeight < 44 || metrics.width < 280) {
      throw new Error('Haven Reach sector atlas did not render nine accessible detail controls at a usable width: ' + JSON.stringify(metrics));
    }
    await evaluate('document.querySelector("#sectorCards .sector-atlas-card")?.scrollIntoView({block:"center",inline:"nearest"})');
    await sleep(120);
    await capturePanelScreenshot(viewport, 'sector-atlas');
    const navigation = await evaluate('(() => { const button=document.querySelector("#sectorCards .sector-atlas-jump[data-sector-jump]"); if(!button)return {available:false,targetFound:false}; const sectorKey=button.getAttribute("data-sector-jump"); const target=Array.from(document.querySelectorAll("#sectorCards .sector-detail-card")).find(card=>card.dataset.sectorDetail===sectorKey); button.click(); return {available:true,sectorKey,targetFound:Boolean(target)}; })()');
    if (!navigation.available || !navigation.targetFound) {
      throw new Error('Sector atlas detail control is not connected to its matching sector card: ' + JSON.stringify(navigation));
    }
    const sectorCardVisibleCheck='(() => { const card=document.querySelector("#sectorCards .sector-detail-card.is-atlas-target"); const rect=card?.getBoundingClientRect(); return Boolean(rect&&rect.top<window.innerHeight&&rect.bottom>0); })()';
    await waitFor(async () => evaluate(sectorCardVisibleCheck), 'selected sector detail card to enter the viewport');
    const targetVisible = await evaluate(sectorCardVisibleCheck);
    if (!targetVisible) throw new Error('Selecting a sector atlas cell did not bring its detail card into view.');
    record(viewport + ': sector atlas detail button navigates to the matching card', {...metrics,...navigation,targetVisible});
    await evaluate('window.scrollTo(0,0)');
  };
  const captureNpcFactionScreenshot = async (viewport) => {
    await waitFor(async () => evaluate('document.querySelectorAll("#npcDirectory .npc-art-frame").length === 3'), 'three scripted NPC faction emblems');
    await evaluate('document.querySelector("#npcDirectory")?.scrollIntoView({block:"center",inline:"nearest"})');
    await waitFor(async () => evaluate('Array.from(document.querySelectorAll("#npcDirectory .npc-art-image")).length === 3 && Array.from(document.querySelectorAll("#npcDirectory .npc-art-image")).every(image => image.complete && image.naturalWidth > 0)'), 'three original NPC faction emblems loaded');
    const metrics = await evaluate('(() => { const directory=document.querySelector("#npcDirectory"); const images=Array.from(directory?.querySelectorAll(".npc-art-image")||[]); return { present:Boolean(directory), emblems:images.length, loaded:images.filter(image=>image.complete&&image.naturalWidth>0).length, width:directory?.getBoundingClientRect().width||0 }; })()');
    if (!metrics.present || metrics.emblems !== 3 || metrics.loaded !== 3 || metrics.width < 280) {
      throw new Error('Scripted NPC faction emblems did not render correctly: ' + JSON.stringify(metrics));
    }
    await sleep(120);
    await capturePanelScreenshot(viewport, 'npc-factions');
    await evaluate('window.scrollTo(0,0)');
    record(viewport + ': all three original NPC faction emblems load at the expected width', metrics);
  };
  const captureTradeMarketScreenshot = async (viewport) => {
    await waitFor(async () => evaluate('document.querySelectorAll("#tradeMarkets .trade-market-card").length === 4'), 'four NPC trade market cards');
    const metrics = await evaluate('(() => { const markets=Array.from(document.querySelectorAll("#tradeMarkets .trade-market-card")); const svg=document.querySelector("#tradeRouteMap svg"); return { markets:markets.length, goods:document.querySelectorAll("#tradeMarkets .trade-market-good").length, supplyRows:document.querySelectorAll("#tradeMarkets .trade-market-good--supply").length, demandRows:document.querySelectorAll("#tradeMarkets .trade-market-good--demand").length, neutralRows:document.querySelectorAll("#tradeMarkets .trade-market-good--neutral").length, routeNodes:svg?.querySelectorAll(".trade-route-market").length||0, routeSpokes:svg?.querySelectorAll(".trade-route-spoke").length||0, mapWidth:svg?.getBoundingClientRect().width||0, width:document.querySelector("#tradeMarkets")?.getBoundingClientRect().width||0 }; })()');
    if (metrics.markets !== 4 || metrics.goods !== 20 || metrics.supplyRows < 4 || metrics.demandRows < 4 || metrics.routeNodes !== 4 || metrics.routeSpokes !== 4 || metrics.mapWidth < 170 || metrics.width < 280) {
      throw new Error('NPC trade market specialties or route network did not render correctly: ' + JSON.stringify(metrics));
    }
    await evaluate('document.querySelector("#tradeRouteMap")?.scrollIntoView({block:"center",inline:"nearest"})');
    await sleep(120);
    await capturePanelScreenshot(viewport, 'trade-route-map');
    await evaluate('document.querySelector("#tradeMarkets")?.previousElementSibling?.scrollIntoView({block:"start",inline:"nearest"})');
    await sleep(120);
    await capturePanelScreenshot(viewport, 'trade-markets');
    await evaluate('window.scrollTo(0,0)');
    record(viewport + ': four faction markets show supply/demand prices and their home-system route network', metrics);
  };

  const pageLoaded = waitEvent('Page.loadEventFired');
  await command('Page.navigate', { url: base.origin + '/' });
  await pageLoaded;
  await waitFor(() => visible('#authView'), 'desktop authentication screen');
  const title = await evaluate('document.title');
  if (!title.includes('ORVANTA')) throw new Error('Unexpected page title: ' + title);
  record('Desktop: application loads and displays authentication', { title });
  // Plan item C5: the language picker switches the page text and keeps the choice.
  const pickLanguage = (lang) => evaluate('(() => { const s=document.querySelector("#languageSelect"); s.value=' + JSON.stringify(lang) + '; s.dispatchEvent(new Event("change")); return true; })()');
  const signInHeading = () => evaluate('document.querySelector("[data-i18n=\\"auth.signIn\\"]")?.textContent || ""');
  await pickLanguage('tr');
  await waitFor(async () => (await signInHeading()) === 'Giriş yap' && (await evaluate('document.documentElement.lang')) === 'tr', 'Turkish page text');
  const savedLanguage = await evaluate('localStorage.getItem("orvanta.lang")');
  if (savedLanguage !== 'tr') throw new Error('Language choice was not saved: ' + savedLanguage);
  await pickLanguage('en');
  await waitFor(async () => (await signInHeading()) === 'Sign in', 'English page text');
  record('Desktop: the language picker switches between English and Turkish');

  await fill('#regEmail', email);
  await fill('#regUsername', username);
  await fill('#regPassword', randomBytes(48).toString('base64url'));
  await click('#registerBtn');
  await waitFor(() => visible('#createEmpireView'), 'new-account empire setup');
  record('Desktop: registration reaches empire setup', { username });

  await fill('#empireName', 'ORVANTA E2E ' + runId.slice(-6));
  await fill('#planetType', 'volcanic');
  await click('#createEmpireBtn');
  await waitFor(() => visible('#gameView'), 'game dashboard');
  await waitFor(async () => (await evaluate('document.querySelector("#userBadge")?.textContent || ""')).includes(username), 'authenticated username');
  const homeworld = await evaluate('document.querySelector("#planetName")?.textContent?.trim() || ""');
  if (!homeworld) throw new Error('Homeworld did not render after empire creation.');
  record('Desktop: empire creation opens the game dashboard', { homeworld });
  // Plan item C3: a new empire starts the first-ten-minutes guide as the top card of the task board.
  await waitFor(async () => {
    const card = await evaluate('document.querySelector("#guideCard")?.textContent || ""');
    return card.includes('First steps · 1 / 4') && card.includes('Deep Bore');
  }, 'first-ten-minutes guide card');
  record('Desktop: the first-ten-minutes guide shows its first step');

  // A toast that is not an error, containing the expected words, means the server accepted the action.
  const expectToast = async (expected, label) => {
    await waitFor(async () => {
      const toast = await evaluate('(() => { const t=document.querySelector("#toast"); return t ? { text: t.textContent || "", error: t.classList.contains("error") } : null; })()');
      if (toast?.error) throw new Error(label + ' failed in the browser: ' + toast.text);
      return Boolean(toast?.text.includes(expected));
    }, label);
  };
  const openTab = async (tab) => {
    await click('[data-tab="' + tab + '"]');
    await waitFor(() => visible('[data-panel="' + tab + '"]'), tab + ' panel');
    if(tab==='galaxy'){
      await waitFor(async()=>evaluate('(() => { const svg=document.querySelector("#galaxySystems .galaxy-map-svg"); const mode=matchMedia("(pointer: coarse)").matches?"coarse":"fine"; return svg?.dataset.pointerMode===mode; })()'),'galaxy map rendered for the active pointer mode');
    }
  };
  const auditTabs = ['overview','buildings','research','fleet','combat','explore','npc-contracts','pirates','trade','diplomacy','science','defense','wreckage','galaxy','sectors','community','store'];
  const dismissToastNotice = async () => {
    const dismissed = await evaluate('typeof dismissToast === "function" ? (dismissToast(), true) : false');
    if (!dismissed) throw new Error('Toast dismissal helper is unavailable.');
    await waitFor(async () => !(await visible('#toast')), 'toast dismissed before screenshot', 3_000);
  };
  const fieldText = (selector) => evaluate('document.querySelector(' + JSON.stringify(selector) + ')?.textContent || ""');
  // One short-lived client per statement on the disposable database; only used when E2E_DATABASE_URL is set.
  const sql = async (text, params = []) => {
    const { default: pg } = await import('pg');
    const db = new pg.Client({ connectionString: process.env.E2E_DATABASE_URL });
    await db.connect();
    try { return await db.query(text, params); } finally { await db.end(); }
  };
  // Waits for something the separate worker finishes, reloading the game state between looks.
  const refreshUntil = (check, label) => waitFor(async () => { await evaluate('refresh().then(() => true)'); return check(); }, label, 30_000);
  const OWN_EMPIRE = 'FROM empires e JOIN users u ON u.id=e.user_id WHERE u.username=$1';
  // Plan item F2: claims the open guide step once the worker has finished what it asked for.
  const claimGuideStep = async (nextStep) => {
    await openTab('overview');
    await refreshUntil(() => evaluate('Boolean(document.querySelector("#guideClaimBtn:not([disabled])"))'), 'guide step ready to claim');
    await click('#guideClaimBtn');
    await expectToast('Guide reward', 'guide step claim');
    await waitFor(async () => (await fieldText('#guideCard')).includes('First steps · ' + nextStep + ' / 4'), 'guide step ' + nextStep);
  };
  const awayForTwoHours = () => sql(
    `UPDATE empire_return_reports r SET seen_at=now()-interval '2 hours',last_visit_at=now()-interval '2 hours',resources='{}'::jsonb
       FROM empires e JOIN users u ON u.id=e.user_id WHERE r.empire_id=e.id AND u.username=$1`, [username]
  );
  const noOverflow = async (label, viewportWidth = 390) => {
    const dimensions = await evaluate('({ width: window.innerWidth, documentWidth: document.documentElement.scrollWidth })');
    if (dimensions.documentWidth > viewportWidth + 1) {
      throw new Error(label + ' overflows horizontally: ' + JSON.stringify(dimensions));
    }
    return dimensions;
  };
  const assertTouchTargets = async (label) => {
    const violations = await evaluate('(() => [...document.querySelectorAll(\'button,input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]),select,textarea,[role="button"]\')].filter((element) => { const style=getComputedStyle(element); const rect=element.getBoundingClientRect(); return style.display!=="none" && style.visibility!=="hidden" && rect.width>0 && rect.height>0 && (rect.width<44 || rect.height<44); }).map((element) => ({ tag:element.tagName, id:element.id, label:(element.innerText || element.getAttribute("aria-label") || element.getAttribute("name") || "").trim().slice(0,48), width:Math.round(element.getBoundingClientRect().width), height:Math.round(element.getBoundingClientRect().height) })) )()');
    if (violations.length) throw new Error(label + ' has touch targets smaller than 44px: ' + JSON.stringify(violations.slice(0,12)));
    return { undersizedTargets: 0 };
  };

  await openTab('buildings');
  await waitFor(() => evaluate('Boolean(document.querySelector("[data-build=\\"deep_bore\\"]:not([disabled])"))'), 'metal extractor upgrade button');
  await click('[data-build="deep_bore"]');
  await expectToast('Construction started', 'building upgrade');
  // The queue holds three jobs, so one build leaves the buttons enabled and shows the job in the queue list.
  await waitFor(async () => (await fieldText('#buildStatus')).includes('1 / 3 queue slots'), 'construction queue shown as busy');
  record('Desktop: a building upgrade starts and the queue shows it');
  if (process.env.E2E_DATABASE_URL) {
    const job = await sql(
      `SELECT bj.duration_seconds FROM building_jobs bj JOIN planets p ON p.id=bj.planet_id JOIN empires e ON e.id=p.empire_id
        JOIN users u ON u.id=e.user_id WHERE u.username=$1 AND bj.building_key='deep_bore' ORDER BY bj.created_at LIMIT 1`, [username]
    );
    if (Number(job.rows[0]?.duration_seconds) !== 60) throw new Error('The guided Deep Bore should take 60 seconds, not ' + job.rows[0]?.duration_seconds);
    record('Desktop: the guided Deep Bore upgrade takes one minute');
    // The minute is skipped in the disposable database; the worker finishes the job and the guide's Claim opens.
    await sql(`UPDATE building_jobs bj SET completes_at=now() FROM planets p, empires e, users u
      WHERE p.id=bj.planet_id AND e.id=p.empire_id AND u.id=e.user_id AND u.username=$1 AND bj.building_key='deep_bore'`, [username]);
    await claimGuideStep(2);
    record('Desktop: the finished Deep Bore opens the guide reward and the second step');
  }

  await openTab('explore');
  await fill('#missionType', 'resource_survey');
  await fill('#expeditionShip', 'spark');
  await fill('#shipCount', '1');
  await click('#sendExpeditionBtn');
  await expectToast('Expedition launched', 'expedition launch');
  // The overview's expedition list is the one the client fills after a refresh. Rows show the translated mission
  // name, so the check goes by the row's mission key and its English name.
  await waitFor(() => evaluate('Boolean(document.querySelector(\'#expeditionList [data-expedition-type="resource_survey"]\'))'), 'expedition listed');
  if (!(await fieldText('#expeditionList')).includes('Resource Survey')) throw new Error('The expedition list does not show the mission name.');
  record('Desktop: a spark expedition launches and is listed');
  if (process.env.E2E_DATABASE_URL) {
    await sql(`UPDATE expeditions x SET completes_at=now() ${OWN_EMPIRE} AND x.empire_id=e.id AND x.status='active'`, [username]);
    await claimGuideStep(3);
    record('Desktop: the returned Spark opens the guide reward and the third step');
  }

  // Plan item D1: a discovery chain starts on the Explore screen and its first leg flies with the other Spark.
  await openTab('explore');
  await waitFor(() => evaluate('Boolean(document.querySelector(\'[data-chain-start="whispering_signal"]\'))'), 'discovery chain list');
  await click('[data-chain-start="whispering_signal"]');
  await expectToast('Chain started', 'discovery chain start');
  await waitFor(() => evaluate('Boolean(document.querySelector(\'[data-chain-dispatch="whispering_signal"]\'))'), 'chain leg button');
  await click('[data-chain-dispatch="whispering_signal"]');
  await expectToast('Scout sent', 'discovery chain leg');
  await waitFor(async () => (await fieldText('[data-chain-card="whispering_signal"]')).includes('The scout returns in'), 'chain leg shown as out');
  record('Desktop: a discovery chain starts and sends its first scout');
  // Plan item D3: every chain's artifact is listed (seven with the Y3 science chain), none found yet, three slots free.
  await waitFor(async () => (await evaluate('document.querySelectorAll("[data-artifact-card]").length')) === 7, 'artifact list');
  await waitFor(async () => (await fieldText('#artifactCount')).includes('0 / 3 equipped'), 'three free artifact slots');
  await waitFor(async () => (await fieldText('[data-artifact-card="echo_lens"]')).includes('NOT FOUND'), 'an artifact not found yet');
  record('Desktop: the seven artifacts are listed with three free slots');
  if (process.env.E2E_DATABASE_URL) {
    await sql(
      `UPDATE empire_discovery_chains c SET leg_completes_at=now()-interval '1 second' FROM empires e JOIN users u ON u.id=e.user_id
        WHERE c.empire_id=e.id AND u.username=$1 AND c.chain_key='whispering_signal'`, [username]
    );
    await evaluate('renderChains()');
    await waitFor(() => evaluate('Boolean(document.querySelector(\'[data-chain-choose="whispering_signal"][data-choice="careful"]\'))'), 'chain step answers');
    await click('[data-chain-choose="whispering_signal"][data-choice="careful"]');
    await expectToast('Veyra gets a clean recording', 'discovery chain answer');
    await waitFor(async () => (await fieldText('[data-chain-card="whispering_signal"]')).includes('STEP 2 / 3'), 'chain moves to its second step');
    record('Desktop: a returned scout opens the step and a careful answer moves the chain on');
  } else {
    steps.push({ name: 'Desktop: discovery chain answer', status: 'SKIPPED', reason: 'set E2E_DATABASE_URL to bring the scout back early in the disposable database' });
  }

  await openTab('community');
  await fill('#tradeGiveResource', 'metal');
  await fill('#tradeGiveAmount', '100');
  await fill('#tradeWantResource', 'nanite');
  await fill('#tradeWantAmount', '50');
  await click('#createTradeBtn');
  await expectToast('Trade offer published', 'trade offer');
  await waitFor(async () => (await fieldText('#myPlayerTradeOffers')).includes('100'), 'own trade offer listed');
  record('Desktop: a player trade offer is published and listed');

  if (process.env.E2E_DATABASE_URL) {
    // New empires are protected for 7 days. A second disposable empire is created through the API and both
    // protections are lifted directly in the disposable database so the attack form can be used.
    const defenderName = ('e2e_def_' + runId).slice(0, 24);
    const api = async (path, body, cookie) => fetch(base.origin + path, {
      method: 'POST', headers: { 'content-type': 'application/json', origin: base.origin, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body)
    });
    const defenderBody = { email: defenderName + '@example.test', username: defenderName, password: randomBytes(36).toString('base64url') };
    let registered = await api('/api/auth/register', defenderBody);
    // Registration allows a few accounts per minute per address; wait out the window once if earlier steps used it.
    if (registered.status === 429) {
      const waitSeconds = Math.min(65, Number(registered.headers.get('retry-after')) || 61);
      await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000));
      registered = await api('/api/auth/register', defenderBody);
    }
    if (registered.status !== 201) throw new Error('Defender registration failed with ' + registered.status);
    const defenderCookie = (registered.headers.getSetCookie?.() || []).find((value) => value.startsWith('orvanta_session='))?.split(';', 1)[0];
    const defenderEmpire = await api('/api/empire', { name: 'E2E Target ' + runId.slice(-6), planetType: 'terran' }, defenderCookie);
    if (defenderEmpire.status !== 201) throw new Error('Defender empire creation failed with ' + defenderEmpire.status);
    await sql("UPDATE empires e SET pvp_protection_until=now()-interval '1 second' FROM users u WHERE u.id=e.user_id AND u.username=ANY($1)", [[username, defenderName]]);
    await openTab('combat');
    await waitFor(() => evaluate('[...document.querySelectorAll("#combatTarget option")].some((o) => o.value && o.textContent.includes(' + JSON.stringify(defenderName) + '))'), 'defender listed as an eligible target');
    await evaluate('(() => { const select=document.querySelector("#combatTarget"); const option=[...select.options].find((o) => o.textContent.includes(' + JSON.stringify(defenderName) + ')); select.value=option.value; select.dispatchEvent(new Event("change",{bubbles:true})); return true; })()');
    await fill('#attackSpark', '1');
    await click('#launchAttackBtn');
    await expectToast('Fleet dispatched', 'attack launch');
    await waitFor(async () => (await fieldText('#combatFleets')).includes('outbound'), 'outbound fleet listed');
    record('Desktop: an attack fleet is dispatched at another player and listed as outbound', { defender: defenderName });
  } else {
    steps.push({ name: 'Desktop: attack flow', status: 'SKIPPED', reason: 'set E2E_DATABASE_URL to lift new-empire protection in the disposable database' });
  }

  if (process.env.E2E_DATABASE_URL) {
    // Plan item C4: two hours away in the disposable database, then the overview shows the return report card.
    await awayForTwoHours();
    await openTab('overview');
    await evaluate('refresh().then(() => true)');
    await waitFor(async () => (await visible('#returnReport')) && (await fieldText('#returnReport')).includes('While you were away'), 'return report card');
    await click('#returnReportSeenBtn');
    await waitFor(async () => !(await visible('#returnReport')), 'return report card closes once read');
    record('Desktop: the return report shows what happened while away and closes once read');
  } else {
    steps.push({ name: 'Desktop: return report', status: 'SKIPPED', reason: 'set E2E_DATABASE_URL to move the last visit back in the disposable database' });
  }

  for (const tab of ['buildings', 'research', 'fleet', 'sectors', 'community']) {
    await click('[data-tab="' + tab + '"]');
    const panelSelector = JSON.stringify('[data-panel="' + tab + '"]');
    await waitFor(() => evaluate('(() => { const e=document.querySelector(' + panelSelector + '); return Boolean(e && !e.classList.contains("hidden")); })()'), tab + ' navigation');
    record('Desktop: ' + tab + ' panel opens');
  }

  // Plan item D2: the NPC contracts screen shows standing with the three neighbors and the tier-locked contract.
  await openTab('npc-contracts');
  await waitFor(() => evaluate('document.querySelectorAll("[data-reputation-card]").length === 3'), 'three reputation cards');
  const standing = await evaluate('document.querySelector("[data-reputation-card=\\"helion_exchange\\"]").textContent');
  if (!/TIER [1-5] \/ 5/.test(standing)) throw new Error('Unexpected reputation card: ' + standing);
  const vaultButton = await evaluate('document.querySelector("[data-launch-npc-contract=\\"helion_vault_transfer\\"]").textContent');
  if (!vaultButton.includes('Opens at Partner')) throw new Error('The tier-3 contract is not shown as locked: ' + vaultButton);
  record('Desktop: NPC standing shows five tiers and keeps the tier-3 contract closed');

  // Plan item E1: five pirate nests, with the two opening tiers open to a new empire.
  await openTab('pirates');
  await waitFor(() => evaluate('document.querySelectorAll("[data-pirate-nest]").length === 5'), 'five pirate nests');
  const thirdNest = await evaluate('document.querySelector("[data-launch-pirate-raid=\\"3\\"]").textContent');
  if (!thirdNest.includes('Opens at Empire level')) throw new Error('The tier-3 nest is not shown as locked: ' + thirdNest);
  record('Desktop: pirate nests show five tiers and keep the tier-3 nest closed');

  // Plan item F2: the six paths. Y4 offers new players a taster task from the paths they have not tried.
  await openTab('overview');
  await refreshUntil(async () => (await fieldText('#taskBoard')).includes('NEW PATH'), 'a NEW PATH taster on the task board');
  record('Desktop: the task board offers a NEW PATH taster task');

  if (process.env.E2E_DATABASE_URL) {
    // Science (Y3): research opens side technologies. Far Listening 1 opens Ballast Holds, which the player switches on.
    await sql(`INSERT INTO technologies(empire_id,technology_key,level) SELECT e.id,'far_listening',1 ${OWN_EMPIRE}
      ON CONFLICT(empire_id,technology_key) DO UPDATE SET level=GREATEST(technologies.level,1)`, [username]);
    await openTab('science');
    await waitFor(async () => { await evaluate('renderScience().then(() => true)'); return evaluate('Boolean(document.querySelector(\'[data-science-tech="ballast_holds"]\'))'); }, 'Ballast Holds open after research', 30_000);
    await click('[data-science-tech="ballast_holds"]');
    await expectToast('Side technology on', 'side technology switch');
    record('Desktop: research opens a side technology that the player switches on');

    // Diplomacy (Y2): a goodwill envoy leaves for Helion and is listed as out.
    await openTab('diplomacy');
    await waitFor(() => evaluate('Boolean(document.querySelector(\'[data-diplo-goodwill="helion_exchange"]\'))'), 'goodwill envoy button');
    await click('[data-diplo-goodwill="helion_exchange"]');
    await expectToast('Envoy sent', 'goodwill envoy');
    await waitFor(async () => (await fieldText('#diploEnvoys')).includes('ACTIVE'), 'envoy listed as out');
    record('Desktop: a goodwill envoy leaves for an NPC and is listed');

    // Trade (Y1): two Wayfarers are placed in the disposable database, then a quoted convoy leaves.
    const giveShips = (shipKey, quantity) => sql(
      `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) SELECT e.id,e.home_planet_id,$2,$3 ${OWN_EMPIRE}
        ON CONFLICT (empire_id,planet_id,ship_key) DO UPDATE SET quantity=ship_inventory.quantity+EXCLUDED.quantity,updated_at=now()`,
      [username, shipKey, quantity]
    );
    await giveShips('wayfarer', 2);
    await evaluate('refresh().then(() => true)');
    await openTab('trade');
    await waitFor(async () => (await evaluate('document.querySelectorAll("[data-trade-market]").length')) === 4, 'four trade markets');
    // The convoy form starts with one Wayfarer, not the whole hauler fleet; the player adds the second one.
    await waitFor(() => evaluate('Number(document.querySelector(\'[data-trade-ship="wayfarer"]\')?.max || 0) === 2'), 'Wayfarers in the convoy form');
    await fill('[data-trade-ship="wayfarer"]', '2');
    await fill('#tradeQuantity', '20');
    await click('#tradeQuoteBtn');
    await waitFor(async () => (await fieldText('#tradeQuote')).includes('Buy 20'), 'convoy quote');
    await click('#tradeLaunchBtn');
    await expectToast('Convoy sent', 'trade convoy');
    await waitFor(async () => (await fieldText('#tradeConvoys')).includes('ACTIVE'), 'convoy listed as under way');
    record('Desktop: a quoted trade convoy leaves between two markets and is listed');

    // Colony (B4): a Seed Ark founds a colony on a free slot of the home system.
    await giveShips('seed_ark', 1);
    await evaluate('refresh().then(() => true)');
    await openTab('fleet');
    await waitFor(() => evaluate('Boolean(document.querySelector("#launchColonyBtn:not([disabled])"))'), 'Seed Ark launch button');
    const freeSlot = await sql(
      `SELECT s.slot FROM generate_series(1,8) AS s(slot) CROSS JOIN empires e JOIN users u ON u.id=e.user_id JOIN planets home ON home.id=e.home_planet_id
        WHERE u.username=$1
        AND NOT EXISTS (SELECT 1 FROM planets p WHERE p.system_x=home.system_x AND p.system_y=home.system_y AND p.planet_slot=s.slot)
        AND NOT EXISTS (SELECT 1 FROM colony_missions m WHERE m.system_x=home.system_x AND m.system_y=home.system_y AND m.planet_slot=s.slot AND m.status='outbound')
        ORDER BY s.slot LIMIT 1`, [username]
    );
    if (!freeSlot.rowCount) throw new Error('The home system has no free slot for the colony test.');
    await fill('#colonySlot', String(freeSlot.rows[0].slot));
    await fill('#colonyName', 'E2E Colony');
    await click('#launchColonyBtn');
    await expectToast('Seed Ark launched', 'colony launch');
    await sql(`UPDATE colony_missions m SET arrives_at=now() ${OWN_EMPIRE} AND m.empire_id=e.id AND m.status='outbound'`, [username]);
    await refreshUntil(async () => (await fieldText('#colonyPanel')).includes('E2E Colony'), 'founded colony listed');
    record('Desktop: a Seed Ark founds a colony that is listed with its role');
  } else {
    steps.push({ name: 'Desktop: science, diplomacy, trade and colony flows', status: 'SKIPPED', reason: 'set E2E_DATABASE_URL to give ships and skip timers in the disposable database' });
  }

  if (process.env.PANEL_SCREENSHOT_DIR) {
    await dismissToastNotice();
    for (const tab of auditTabs) {
      await openTab(tab);
      await evaluate('window.scrollTo(0,0)');
      await sleep(100);
      await capturePanelScreenshot('desktop', tab);
      if (tab === 'galaxy') await captureGalaxyMapScreenshot('desktop');
      if (tab === 'sectors') await captureSectorAtlasScreenshot('desktop');
      if (tab === 'galaxy') await captureNpcFactionScreenshot('desktop');
      if (tab === 'trade') await captureTradeMarketScreenshot('desktop');
      await noOverflow('Desktop ' + tab + ' panel', 1440);
    }
    record('Desktop: theme audit screenshots captured for every primary panel', { count: panelScreenshots.length });
  }
  await click('[data-tab="overview"]');
  await waitFor(() => visible('#planetName'), 'desktop overview before screenshot');
  await dismissToastNotice();
  await captureDesktopScreenshot?.();

  await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  const keyboardFocus = await evaluate('(() => { const element=document.activeElement; const style=getComputedStyle(element); return { tag:element?.tagName || "", id:element?.id || "", focusVisible:Boolean(element?.matches(":focus-visible")), outlineStyle:style.outlineStyle, outlineWidth:style.outlineWidth }; })()');
  if (!keyboardFocus.focusVisible || Number.parseFloat(keyboardFocus.outlineWidth) < 2 || keyboardFocus.outlineStyle === 'none') {
    throw new Error('Keyboard Tab did not reveal the visible focus ring: ' + JSON.stringify(keyboardFocus));
  }
  record('Accessibility: keyboard Tab reveals a visible focus ring', keyboardFocus);

  await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await command('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const touchMode = await evaluate('({ coarsePointer:matchMedia("(pointer: coarse)").matches, maxTouchPoints:navigator.maxTouchPoints })');
  if (!touchMode.coarsePointer || touchMode.maxTouchPoints < 1) throw new Error('Mobile browser did not enter coarse-pointer touch mode: ' + JSON.stringify(touchMode));
  record('Mobile: browser is running in coarse-pointer touch mode', touchMode);
  await click('[data-tab="overview"]');
  const mobile = await evaluate('({width:window.innerWidth,documentWidth:document.documentElement.scrollWidth})');
  if (mobile.width !== 390) throw new Error('Mobile viewport did not apply: ' + JSON.stringify(mobile));
  if (mobile.documentWidth > mobile.width + 1) throw new Error('Mobile layout has horizontal overflow: ' + JSON.stringify(mobile));
  await click('[data-tab="buildings"]');
  await waitFor(() => visible('[data-panel="buildings"]'), 'mobile buildings panel');
  record('Mobile: 390px responsive layout and navigation have no horizontal overflow', mobile);
  for (const tab of auditTabs) {
    await openTab(tab);
    await noOverflow('Mobile ' + tab + ' panel', 390);
    const touchTargets = await assertTouchTargets('Mobile ' + tab);
    await evaluate('window.scrollTo(0,0)');
    await sleep(100);
    await capturePanelScreenshot('mobile', tab);
    if (tab === 'galaxy') await captureGalaxyMapScreenshot('mobile');
    if (tab === 'sectors') await captureSectorAtlasScreenshot('mobile');
    if (tab === 'galaxy') await captureNpcFactionScreenshot('mobile');
    if (tab === 'trade') await captureTradeMarketScreenshot('mobile');
  }
  record('Mobile: all primary panels fit 390px and theme audit screenshots were captured', { count: panelScreenshots.length, touchTargets: 'all visible controls >=44px' });
  await command('Emulation.setTouchEmulationEnabled', { enabled: false });

  // Responsive acceptance matrix: validate the overview at every planned viewport,
  // then exercise every primary panel at the narrowest supported mobile width.
  const responsiveViewports = [
    { label: '360x800 narrow mobile', width: 360, height: 800, mobile: true },
    { label: '390x844 mobile', width: 390, height: 844, mobile: true },
    { label: '768x1024 tablet portrait', width: 768, height: 1024, mobile: true },
    { label: '1024x768 tablet landscape', width: 1024, height: 768, mobile: false },
    { label: '1440x1000 desktop', width: 1440, height: 1000, mobile: false }
  ];
  for (const viewport of responsiveViewports) {
    await command('Emulation.setDeviceMetricsOverride', {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: 1,
      mobile: viewport.mobile
    });
    await openTab('overview');
    const dimensions = await noOverflow('Responsive ' + viewport.label, viewport.width);
    if (dimensions.width !== viewport.width) {
      throw new Error('Responsive viewport did not apply: ' + JSON.stringify(dimensions));
    }
    record('Responsive: ' + viewport.label + ' overview has no horizontal overflow', dimensions);
    if (viewport.width === 360) {
      for (const tab of ['buildings', 'research', 'fleet', 'combat', 'explore', 'npc-contracts', 'pirates', 'trade', 'diplomacy', 'science', 'defense', 'wreckage', 'galaxy', 'sectors', 'community', 'store']) {
        await openTab(tab);
        await noOverflow('Responsive 360px ' + tab + ' panel', 360);
      }
      record('Responsive: all primary panels have no horizontal overflow at 360px');
    }
  }

  // Restore the mobile reference viewport before capturing the mobile screenshot.
  await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await openTab('overview');
  await waitFor(() => visible('#planetName'), 'mobile overview before screenshot');

  // Plan item F2: the guide card and the return report on a phone.
  await openTab('overview');
  await waitFor(() => visible('#guideCard'), 'mobile guide card');
  await noOverflow('Mobile guide card');
  await click('#guideSkipBtn');
  await expectToast('Guide skipped', 'guide skip');
  await waitFor(async () => !(await evaluate('Boolean(document.querySelector("#guideCard"))')), 'guide card removed after skipping');
  record('Mobile: the guide card fits 390px and can be skipped');
  if (process.env.E2E_DATABASE_URL) {
    await awayForTwoHours();
    await refreshUntil(async () => (await visible('#returnReport')) && (await fieldText('#returnReport')).includes('While you were away'), 'mobile return report card');
    await noOverflow('Mobile return report');
    await click('#returnReportSeenBtn');
    await waitFor(async () => !(await visible('#returnReport')), 'mobile return report closes once read');
    record('Mobile: the return report fits 390px and closes once read');
  }
  await dismissToastNotice();
  await captureScreenshot?.();

  if(browserCoverageStarted){
    const beforeReloadCoverage=await command('Profiler.takePreciseCoverage');
    browserCoverageSnapshots.push(...(Array.isArray(beforeReloadCoverage.result)?beforeReloadCoverage.result:[]));
  }
  const reloaded = waitEvent('Page.loadEventFired');
  await command('Page.reload', { ignoreCache: true });
  await reloaded;
  await waitFor(() => visible('#gameView'), 'game dashboard restored after refresh');
  await waitFor(async () => (await evaluate('document.querySelector("#userBadge")?.textContent || ""')).includes(username), 'session restored after refresh');
  record('Session: authenticated empire survives page refresh');

  await click('#logoutBtn');
  await waitFor(() => visible('#authView'), 'authentication screen after logout');
  await waitFor(async () => !(await visible('#gameView')), 'game dashboard hidden after logout');
  record('Session: logout returns to the authentication screen');
  if (errors.length) throw new Error('Uncaught browser exceptions: ' + errors.join(' | '));
} catch (error) {
  failure = error;
  errors.push(error.stack || error.message);
} finally {
  if (process.env.SCREENSHOT_PATH && captureScreenshot && !screenshotSaved && socket?.readyState === WebSocket.OPEN) {
    try { await captureScreenshot(); } catch (error) { console.error('Optional screenshot could not be saved: ' + JSON.stringify(error.message)); }
  }
  let browserCoverageScripts=0;
  if(browserCoverageStarted&&socket?.readyState===WebSocket.OPEN){
    try{
      const coverage=await command('Profiler.takePreciseCoverage');
      await command('Profiler.stopPreciseCoverage');
      browserCoverageSnapshots.push(...(Array.isArray(coverage.result)?coverage.result:[]));
      const records=browserCoverageSnapshots;
      browserCoverageScripts=new Set(records.map(script=>script.url).filter(Boolean)).size;
      if(!browserCoverageScripts)throw new Error('Chromium returned no precise coverage scripts.');
      const path=outputPath(process.env.BROWSER_COVERAGE_PATH,'BROWSER_COVERAGE_PATH');
      await mkdir(dirname(path),{recursive:true});
      await writeFile(path,JSON.stringify({result:records})+'\n',{mode:0o600});
      record('Coverage: captured V8 execution data for '+browserCoverageScripts+' browser scripts');
    }catch(error){
      failure=failure||error;
      errors.push('Browser V8 coverage capture failed: '+(error.stack||error.message));
    }
  }
  const report = {
    status: failure ? 'FAIL' : 'PASS',
    baseUrl: base.origin,
    runId,
    browser: 'Chromium via Chrome DevTools Protocol',
    viewports: ['1440x1000 desktop', '390x844 mobile'],
    durationMs: Date.now() - startedAt,
    steps,
    panelScreenshots,
    browserCoverageScripts,
    errors,
    note: 'Creates one disposable browser-E2E account and empire. Use only an isolated test/staging database.'
  };
  if (process.env.REPORT_PATH) {
    const path = outputPath(process.env.REPORT_PATH, 'REPORT_PATH');
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
  }
  if (socket?.readyState === WebSocket.OPEN) socket.close();
  const exited = () => browser.exitCode !== null || browser.signalCode !== null;
  const waitForExit = () => (exited() ? Promise.resolve() : Promise.race([new Promise((resolve) => browser.once('exit', resolve)), sleep(2_000)]));
  browser.kill('SIGTERM');
  await waitForExit();
  if (!exited()) {
    browser.kill('SIGKILL');
    await waitForExit();
  }
  // Chrome's helper processes can still be writing the profile for a moment after the main process exits,
  // so retry the removal, and never let cleanup turn a finished run into a failure.
  try {
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch (error) {
    console.error('Temporary Chrome profile could not be removed: ' + JSON.stringify(error.message));
  }
  console.log('\nORVANTA BROWSER E2E RESULT\n' + JSON.stringify(report, null, 2));
}
if (failure) throw failure;
