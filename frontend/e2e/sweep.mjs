#!/usr/bin/env node
// The responsive sweep (docs/tickets/responsive-design.md T1): visits every route in e2e/routes.js as the GM and as
// the player on every device in WIDTHS (phone, phone-landscape, tablet, laptop, monitor), opens the DIALOGS, and
//   FAILS on horizontal overflow: the page, or a page-sized scroller inside it, scrolls sideways, or content is CUT
//         OFF at the right edge (a clipping ancestor hides it, so it cannot even be scrolled to);
//   FAILS on a text box under 16px on a touchscreen (phone either way up, tablet) (iPhone Safari zooms the whole page in when one is tapped);
//   WARNS on tap targets under 40px (touch devices only), page errors, and dialogs that would not open;
//   saves a screenshot of every visit to e2e/screenshots/slot-N/<width>/<who>/<page>.png (gitignored).
//
// Runs against the e2e stack, never the dev servers: start it with `bash scripts/e2e-up.sh` (same E2E_SLOT).
//
//   node e2e/sweep.mjs                         # everything, slot $E2E_SLOT (default 0)
//   node e2e/sweep.mjs --only characters,npcs  # routes whose path contains any of these
//   node e2e/sweep.mjs --only =/campaigns      # a leading = matches the whole path exactly (/campaigns alone)
//   node e2e/sweep.mjs --widths phone,tablet --as player --no-dialogs
//   node e2e/sweep.mjs --engine webkit         # Safari's engine (iPhone/iPad stand-in); also firefox. Default chromium
//                                              # (Chrome on Android). Non-Chromium shots go to slot-N-<engine>/.
//
// Exit code 1 when anything overflows, so it can gate (/ship-it, and CI in T14). A report is written beside the
// screenshots as report.json.
import * as playwright from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROUTES, DIALOGS, WIDTHS, expandRoute, fillPath } from './routes.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MIN_TAP = 40;

// ── Arguments ───────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const slot = Number(opt('slot') ?? process.env.E2E_SLOT ?? 0);
if (!Number.isInteger(slot) || slot < 0) throw new Error(`bad slot: ${slot}`);
const only = opt('only')?.split(',').map((s) => s.trim()).filter(Boolean);
const widths = opt('widths') ? WIDTHS.filter((w) => opt('widths').split(',').includes(w.name)) : WIDTHS;
const whoFilter = opt('as')?.split(',');
const withDialogs = !args.includes('--no-dialogs');
const engine = opt('engine') ?? 'chromium';
if (!['chromium', 'webkit', 'firefox'].includes(engine)) throw new Error(`bad engine: ${engine}`);
const BASE = `http://localhost:${5174 + 10 * slot}`;

const fixturePath = path.join(HERE, `fixture.slot-${slot}.json`);
if (!fs.existsSync(fixturePath)) {
  console.error(`No ${path.basename(fixturePath)}: run \`E2E_SLOT=${slot} bash scripts/e2e-up.sh\` first.`);
  process.exit(2);
}
const fx = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
const SHOTS = path.join(HERE, 'screenshots', engine === 'chromium' ? `slot-${slot}` : `slot-${slot}-${engine}`);

const slug = (s) => s.replace(/^\//, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'root';
const matches = (p, o) => (o.startsWith('=') ? p === o.slice(1) : p.includes(o));
const wanted = (route) => !only || only.some((o) => matches(route.path, o));
const roles = (as) => as.filter((r) => !whoFilter || whoFilter.includes(r));

// ── Measuring a page ────────────────────────────────────────────────────────
// Runs in the browser. Overflow = the document scrolls sideways, or a scroll container at least half the viewport
// wide does (the app shell scrolls its <main>, not the document). Small sideways scrollers (a tab strip made to
// scroll on purpose) and boxes marked `data-scroll-x` (a wide data table) are not overflow. The offenders are the
// elements sticking out past the right edge.
function measure({ minTap, checkTaps, checkZoom }) {
  const vw = window.innerWidth;
  const doc = document.documentElement;
  const scrollers = [];
  if (doc.scrollWidth > vw + 1) scrollers.push({ what: 'document', scrollWidth: doc.scrollWidth, width: vw });
  const describe = (el) => {
    const id = el.id ? `#${el.id}` : '';
    const test = el.getAttribute('data-testid') ? `[data-testid=${el.getAttribute('data-testid')}]` : '';
    const cls = (typeof el.className === 'string' ? el.className : '').split(/\s+/).slice(0, 4).join('.');
    const text = (el.innerText || '').trim().slice(0, 40).replace(/\s+/g, ' ');
    return `${el.tagName.toLowerCase()}${id}${test}${cls ? '.' + cls : ''}${text ? ` "${text}"` : ''}`;
  };
  const all = [...document.querySelectorAll('body *')];
  // A data table may scroll sideways inside its own box when that box (or an ancestor) is marked
  // `data-scroll-x="<reason>"` (docs/systems/responsive.md). Only an inner box: the document scrolling sideways
  // (checked above) always fails, and so does anything that sticks out of the page outside a marked box.
  const marked = (el) => !!el.closest('[data-scroll-x]');
  for (const el of all) {
    const s = getComputedStyle(el);
    if (!['auto', 'scroll'].includes(s.overflowX)) continue;
    if (el.clientWidth < vw / 2 || marked(el)) continue;
    // A textarea wraps its text, so it never scrolls sideways (WebKit on a scaled Windows screen still reports its
    // scrollWidth in device pixels). One that is itself too wide is still caught below, as sticking out.
    if (el.tagName === 'TEXTAREA') continue;
    if (el.scrollWidth > el.clientWidth + 1) {
      scrollers.push({ what: describe(el), scrollWidth: el.scrollWidth, width: el.clientWidth });
    }
  }
  // Cut off: content that starts on screen and runs past the right edge, where a clipping ancestor
  // (overflow hidden) hides the rest instead of scrolling. Same defect as sideways scroll, but nothing can reach it.
  // Not counted: whatever sits in a small sideways scroller on purpose (a scrolling tab strip), things wholly off
  // screen (a closed drawer), and invisible or screen-reader-only elements.
  const inSmallScroller = (el) => {
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (['auto', 'scroll'].includes(s.overflowX) && (a.clientWidth < vw / 2 || marked(a))) return true;
    }
    return false;
  };
  const visible = (el, r) => {
    if (r.width <= 1 || r.height <= 1) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && Number(s.opacity) !== 0 && s.position !== 'fixed';
  };
  const offenders = [];
  const cutOff = [];
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.right <= vw + 1 || r.left >= vw - 1 || !visible(el, r)) continue;
    // Report the outermost element that sticks out, not each of its children.
    const parent = el.parentElement?.getBoundingClientRect();
    if (parent && parent.right > vw + 1 && parent.left < vw - 1 && el.parentElement !== document.body) continue;
    if (inSmallScroller(el)) continue;
    const item = { el: describe(el), right: Math.round(r.right), width: Math.round(r.width) };
    if (scrollers.length) offenders.push(item);
    else cutOff.push(item);
    if (offenders.length + cutOff.length >= 6) break;
  }
  const smallTaps = [];
  if (checkTaps) {
    const sel = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=checkbox], [role=switch], [role=combobox]';
    for (const el of document.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const s = getComputedStyle(el);
      if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) continue;
      if (r.width < minTap || r.height < minTap) smallTaps.push(`${describe(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
  }
  // iPhone Safari zooms the page in when a text box under 16px gets focus, and does not zoom back out.
  const zoomInputs = [];
  if (checkZoom) {
    const sel = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=color]), select, textarea, [contenteditable=true]';
    for (const el of document.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 16) zoomInputs.push(`${describe(el)} ${size}px`);
    }
  }
  const text = (document.body.innerText || '').trim();
  return { scrollers, offenders, cutOff, smallTaps, zoomInputs, blank: text.length === 0, notFound: /\b404\b|not found/i.test(text.slice(0, 200)) };
}

// Runs in the browser: does the open dialog fit inside the viewport?
function measureDialog() {
  const d = document.querySelector('[role=dialog], [role=alertdialog]');
  if (!d) return null;
  const r = d.getBoundingClientRect();
  return {
    fitsWidth: r.left >= -1 && r.right <= window.innerWidth + 1,
    fitsHeight: r.top >= -1 && r.bottom <= window.innerHeight + 1,
    scrollsInside: d.scrollHeight > d.clientHeight + 1 && ['auto', 'scroll'].includes(getComputedStyle(d).overflowY),
    width: Math.round(r.width), height: Math.round(r.height),
  };
}

// Run in the browser, around a screenshot only (after measuring). The app shell is viewport-high and scrolls its
// <main>, so a full-page screenshot would stop at the fold. Unclip the tall vertical scrollers and their ancestors so
// the whole page is captured, then put the inline styles back for the tab clicks that follow.
function unclip() {
  const changed = [];
  const set = (el, prop, value) => { changed.push([el, prop, el.style[prop]]); el.style[prop] = value; };
  for (const el of document.querySelectorAll('body *')) {
    const s = getComputedStyle(el);
    if (!['auto', 'scroll'].includes(s.overflowY) || el.scrollHeight <= el.clientHeight + 1) continue;
    if (el.clientHeight < window.innerHeight / 2 || el.closest('[role=dialog], [role=alertdialog]')) continue;
    set(el, 'overflowY', 'visible');
    set(el, 'height', 'auto');
    set(el, 'maxHeight', 'none');
    for (let a = el.parentElement; a; a = a.parentElement) {
      set(a, 'height', 'auto');
      set(a, 'maxHeight', 'none');
      set(a, 'overflow', 'visible');
    }
  }
  window.__sweepUnclip = changed;
}
function reclip() {
  for (const [el, prop, value] of (window.__sweepUnclip || []).reverse()) el.style[prop] = value;
  window.__sweepUnclip = [];
}

// ── Logging in ──────────────────────────────────────────────────────────────
async function loginState(browser, who) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const acct = fx.accounts[who];
  await page.goto(`${BASE}/login`);
  await page.fill('#email', acct.email);
  await page.fill('#password', acct.password);
  await page.click('button[type=submit]');
  await page.waitForURL(/\/campaigns$/, { timeout: 15000 });
  // Choosing the campaign is what sets the campaign context (it lives in localStorage, not the URL).
  await page.getByRole('button', { name: /Enter Campaign/ }).first().click();
  await page.waitForURL(/\/dashboard$/, { timeout: 15000 });
  const state = await ctx.storageState();
  await ctx.close();
  return state;
}

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(250);
}

// ── One visit ───────────────────────────────────────────────────────────────
const results = [];
const problems = { overflow: [], zoom: [], warnings: [] };

const touchCdp = new WeakMap(); // page → its CDP session, on touch widths only

async function check(page, { who, width, name, url }) {
  const m = await page.evaluate(measure, { minTap: MIN_TAP, checkTaps: !!width.touch, checkZoom: !!width.touch });
  const shot = path.join(SHOTS, width.name, who, `${name}.png`);
  fs.mkdirSync(path.dirname(shot), { recursive: true });
  await page.evaluate(unclip).catch(() => {});
  if (engine === 'webkit') {
    // WebKit's full-page capture crops to the unscaled width on a scaled Windows screen (osScale, below), so make the
    // viewport as tall as the page and take an ordinary shot instead. Measuring is already done.
    const vp = page.viewportSize();
    const h = await page.evaluate(() => document.documentElement.scrollHeight).catch(() => 0);
    await page.setViewportSize({ width: vp.width, height: Math.max(vp.height, Math.min(Math.round(h * osScale), 16000)) });
    await page.screenshot({ path: shot }).catch(() => {});
    await page.setViewportSize(vp);
  } else {
    await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
  }
  // A full-page shot of a page taller than the screen switches Chromium's touch emulation OFF for the rest of the
  // run: `(pointer: coarse)` stops matching, so every later phone/tablet view was measured and shot as if with a
  // mouse (touch-only controls like HOVER_REVEAL went missing). Turn it back on after every shot.
  await touchCdp.get(page)?.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }).catch(() => {});
  await page.evaluate(reclip).catch(() => {});
  const row = { who, width: width.name, name, url, screenshot: path.relative(HERE, shot), ...m };
  results.push(row);
  if (m.scrollers.length || m.cutOff.length) problems.overflow.push(row);
  if (m.zoomInputs.length) problems.zoom.push(row);
  if (m.blank || m.notFound) problems.warnings.push(`${width.name} ${who} ${name}: page looks ${m.blank ? 'blank' : 'not found'}`);
  return row;
}

/** Click each step: { testId } or { role, name } or { text } or { css } (a selector, e.g. a testid prefix). */
async function clickSteps(page, steps) {
  for (const step of steps) {
    const loc = step.testId ? page.getByTestId(step.testId)
      : step.role ? page.getByRole(step.role, { name: step.name })
      : step.css ? page.locator(step.css)
      : page.getByText(step.text);
    await loc.first().click({ timeout: 5000 });
    await settle(page);
  }
}

async function visitRoute(page, { who, width, route, visit }) {
  const name = slug(route.path) + (visit.label ? `__${visit.label}` : '');
  if (!visit.url) {
    problems.warnings.push(`${route.path}: the fixture has no value for one of its params; not visited`);
    return;
  }
  const errors = [];
  const onError = (e) => errors.push(String(e.message || e).slice(0, 200));
  page.on('pageerror', onError);
  await page.goto(BASE + visit.url);
  await settle(page);
  await check(page, { who, width, name, url: visit.url });
  if (route.tabs) {
    const count = await page.locator('main [role=tab], [role=tablist] [role=tab]').count();
    for (let i = 0; i < count; i++) {
      const tab = page.locator('main [role=tab], [role=tablist] [role=tab]').nth(i);
      if (!(await tab.isVisible().catch(() => false))) continue;
      const label = slug((await tab.innerText().catch(() => `tab${i}`)) || `tab${i}`).slice(0, 30);
      await tab.click({ timeout: 3000 }).catch(() => {});
      await settle(page);
      await check(page, { who, width, name: `${name}__tab-${i}-${label}`, url: visit.url });
    }
  }
  // States a plain visit never reaches (an encounter opened, the editor shown): click the steps, check again.
  for (const view of route.views ?? []) {
    if (view.as && !view.as.includes(who)) continue;
    await page.goto(BASE + visit.url);
    await settle(page);
    try {
      await clickSteps(page, view.steps);
    } catch (e) {
      problems.warnings.push(`${width.name} ${who} ${name} view ${view.name}: could not open (${String(e.message).split('\n')[0]})`);
      continue;
    }
    await check(page, { who, width, name: `${name}__view-${view.name}`, url: visit.url });
  }
  page.off('pageerror', onError);
  for (const e of new Set(errors)) problems.warnings.push(`${width.name} ${who} ${name}: page error: ${e}`);
}

async function openDialog(page, { who, width, dialog }) {
  const extra = dialog.character ? { characterId: fx.characters[dialog.character] } : {};
  const url = fillPath(dialog.path, fx, extra);
  await page.goto(BASE + url);
  await settle(page);
  try {
    await clickSteps(page, dialog.steps);
    await page.locator('[role=dialog], [role=alertdialog]').first().waitFor({ timeout: 5000 });
  } catch (e) {
    problems.warnings.push(`${width.name} ${who} dialog ${dialog.name}: could not open (${String(e.message).split('\n')[0]})`);
    return;
  }
  // Measure the dialog BEFORE check(): its WebKit screenshot resizes the viewport tall and back, and WebKit can lay the
  // dialog out against the tall size for a moment (a 434px dialog "not fitting" a 390px phone-landscape screen was
  // this, in CI on 2026-12-23, while Chromium and Firefox measured it capped and scrolling).
  const d = await page.evaluate(measureDialog);
  const row = await check(page, { who, width, name: `dialog__${dialog.name}`, url });
  row.dialog = d;
  if (d && (!d.fitsWidth || (!d.fitsHeight && !d.scrollsInside))) {
    problems.overflow.push({ ...row, scrollers: [{ what: `dialog ${d.width}×${d.height} does not fit`, scrollWidth: d.width, width: width.width }] });
  }
}

// ── Main ────────────────────────────────────────────────────────────────────
const started = Date.now();
// A full run starts clean; a filtered run (--only/--widths/--as) only overwrites its own screenshots.
if (!only && !opt('widths') && !whoFilter) fs.rmSync(SHOTS, { recursive: true, force: true });
const browser = await playwright[engine].launch();
// WebKit on Windows multiplies the viewport by the OS display scale (at 125%, a 375px viewport lays out at 300 CSS px),
// so measure that scale once and ask for a viewport that much bigger. Its isMobile mode then lays the page out at the
// raw pixel size, so WebKit runs with touch but not isMobile (`pointer: coarse` still matches).
const osScale = await (async () => {
  if (engine !== 'webkit') return 1;
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  const iw = await (await ctx.newPage()).evaluate(() => window.innerWidth);
  await ctx.close();
  return 1000 / iw;
})();
const states = {};
for (const who of ['gm', 'player']) {
  if (!whoFilter || whoFilter.includes(who)) states[who] = await loginState(browser, who);
}

await Promise.all(widths.map(async (width) => {
  for (const who of ['anon', 'gm', 'player']) {
    if (whoFilter && !whoFilter.includes(who)) continue;
    const ctx = await browser.newContext({
      viewport: { width: Math.round(width.width * osScale), height: Math.round(width.height * osScale) },
      hasTouch: !!width.touch,
      isMobile: !!width.mobile && engine === 'chromium', // Firefox has none; WebKit's is broken (above)
      ...(who === 'anon' ? {} : { storageState: states[who] }),
    });
    const page = await ctx.newPage();
    if (engine === 'chromium' && width.touch) touchCdp.set(page, await ctx.newCDPSession(page));
    for (const route of ROUTES) {
      if (!wanted(route) || !roles(route.as).includes(who)) continue;
      for (const visit of expandRoute(route, fx)) {
        try {
          await visitRoute(page, { who, width, route, visit });
        } catch (e) {
          problems.warnings.push(`${width.name} ${who} ${route.path}: ${String(e.message).split('\n')[0]}`);
        }
      }
    }
    if (withDialogs && who !== 'anon') {
      // Last: some dialogs start flows, and nothing after them should see their side effects.
      for (const dialog of DIALOGS) {
        if (dialog.as !== who || (only && !only.some((o) => matches(dialog.path, o) || dialog.name.includes(o)))) continue;
        await openDialog(page, { who, width, dialog }).catch((e) => problems.warnings.push(`${width.name} ${who} dialog ${dialog.name}: ${e.message}`));
      }
    }
    await ctx.close();
  }
}));
await browser.close();

// ── Report ──────────────────────────────────────────────────────────────────
const smallTapPages = results.filter((r) => r.smallTaps.length);
fs.mkdirSync(SHOTS, { recursive: true });
fs.writeFileSync(path.join(SHOTS, 'report.json'), JSON.stringify({ slot, base: BASE, results, problems }, null, 2));

console.log(`\nSwept ${results.length} views (${engine}, slot ${slot}, ${BASE}) in ${Math.round((Date.now() - started) / 1000)}s.`);
console.log(`Screenshots: ${path.relative(process.cwd(), SHOTS)}`);
if (problems.overflow.length) {
  console.log(`\nOVERFLOW: ${problems.overflow.length} view(s) scroll sideways or cut content off`);
  const order = Object.fromEntries(WIDTHS.map((w, i) => [w.name, i]));
  for (const r of [...problems.overflow].sort((a, b) => order[a.width] - order[b.width] || a.name.localeCompare(b.name))) {
    const s = r.scrollers[0];
    const why = s ? `scrolls: ${s.scrollWidth}px in ${s.width}px, ${s.what.slice(0, 50)}` : 'cut off at the right edge';
    console.log(`  ${r.width.padEnd(7)} ${r.who.padEnd(6)} ${r.name}  (${why})`);
    for (const o of [...(r.offenders || []), ...(r.cutOff || [])].slice(0, 3)) console.log(`      -> ${o.el.slice(0, 110)}  right=${o.right}`);
  }
}
if (smallTapPages.length) {
  const total = smallTapPages.reduce((n, r) => n + r.smallTaps.length, 0);
  console.log(`\nWARN: ${total} tap target(s) under ${MIN_TAP}px across ${smallTapPages.length} touch-width view(s) (details in report.json)`);
}
if (problems.zoom.length) {
  console.log(`\nZOOM: ${problems.zoom.length} touch view(s) have a text box under 16px (an iPhone/iPad zooms in when one is tapped)`);
  for (const r of problems.zoom) console.log(`  ${r.who.padEnd(6)} ${r.name}  -> ${r.zoomInputs[0].slice(0, 100)}`);
}
for (const w of problems.warnings) console.log(`WARN: ${w}`);
if (!problems.overflow.length) console.log('\nNo view scrolls sideways or cuts content off.');
process.exit(problems.overflow.length || problems.zoom.length ? 1 : 0);
