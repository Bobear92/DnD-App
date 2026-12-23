// The responsive sweep's route table (docs/tickets/responsive-design.md T1).
//
// Every `path=` in src/App.jsx is either here, written EXACTLY as in App.jsx, or in SKIPPED with a reason:
// src/test/responsiveRoutes.test.js fails the build otherwise, so a new page cannot be left out of the sweep.
//
// `as`: who visits it ('anon' = logged out). `params` fill the `:name` segments from the fixture that
// backend/seed_e2e.py writes (frontend/e2e/fixture.slot-N.json). A param given as an ARRAY visits the route once per
// value (the three characters). `variants(fx)` returns [{ label, params }] to visit a route once per other param
// value (the class page: the fixture's Fighter, whose table fits, and Sorcerer, the widest class table, which must
// scroll inside its own marked box on a phone). `tabs: true` also clicks through every tab on the page. `views` are states a plain
// visit never reaches: each is { name, steps, as? } — the sweep reloads the page, clicks the steps (the same step
// shapes as DIALOGS) and checks it again as `<page>__view-<name>`.

const BOTH = ['gm', 'player'];
const GM = ['gm'];
const ANON = ['anon'];

// The fixture's class plus Sorcerer: its progression table is the widest (654px on a 375px phone), so it
// proves the `data-scroll-x` box (docs/systems/responsive.md) rather than passing only because Fighter's table fits.
const CLASS_PAGES = (fx) => [fx.className, 'Sorcerer'].map((c) => ({ label: c, params: { className: c } }));
const CHARACTERS = (fx) => Object.entries(fx.characters).map(([label, id]) => ({ label, id }));

export const ROUTES = [
  { path: '/login', as: ANON },
  { path: '/forgot-password', as: ANON },
  { path: '/reset-password', as: ANON },
  { path: '/campaigns', as: BOTH },
  { path: '/campaigns/:campaignId/dashboard', as: BOTH },
  { path: '/campaigns/:campaignId/characters', as: BOTH },
  {
    path: '/campaigns/:campaignId/characters/create', as: BOTH,
    // A plain visit shows only the class picker; the step indicator and the race/background grids start at Identity.
    views: [{ name: 'identity', steps: [{ role: 'button', name: /^Fighter/ }, { testId: 'overview-next' }] }],
  },
  { path: '/campaigns/:campaignId/characters/:characterId', as: BOTH, characters: CHARACTERS, tabs: true },
  { path: '/campaigns/:campaignId/locations', as: BOTH },
  { path: '/campaigns/:campaignId/locations/:locationId', as: BOTH },
  { path: '/campaigns/:campaignId/npcs', as: BOTH },
  { path: '/campaigns/:campaignId/npcs/:npcId', as: BOTH, tabs: true },
  { path: '/campaigns/:campaignId/organizations', as: BOTH },
  { path: '/campaigns/:campaignId/organizations/:organizationId', as: BOTH, tabs: true },
  { path: '/campaigns/:campaignId/campaign-time', as: BOTH },
  { path: '/campaigns/:campaignId/timeline', as: BOTH },
  { path: '/campaigns/:campaignId/sessions', as: BOTH },
  { path: '/campaigns/:campaignId/sessions/:sessionId', as: BOTH },
  { path: '/campaigns/:campaignId/members', as: BOTH },
  { path: '/campaigns/:campaignId/settings', as: GM },
  {
    path: '/campaigns/:campaignId/encounters', as: GM,
    // The initiative list shows only once an encounter is opened (the seed has one with the three characters).
    views: [{ name: 'open-encounter', steps: [{ css: '[data-testid^="encounter-row-"]' }] }],
  },
  { path: '/campaigns/:campaignId/encyclopedia', as: BOTH, tabs: true },
  { path: '/campaigns/:campaignId/encyclopedia/maneuvers', as: BOTH },
  { path: '/campaigns/:campaignId/encyclopedia/classes/:className', as: BOTH, variants: CLASS_PAGES },
  { path: '/campaigns/:campaignId/encyclopedia/classes/:className/:subclassName', as: BOTH },
  { path: '/campaigns/:campaignId/encyclopedia/mechanics/jump', as: BOTH },
  { path: '/campaigns/:campaignId/encyclopedia/mechanics/armor-class', as: BOTH },
  { path: '/campaigns/:campaignId/encyclopedia/mechanics/action-economy', as: BOTH },
  { path: '/campaigns/:campaignId/encyclopedia/mechanics/hit-dice', as: BOTH },
  { path: '/campaigns/:campaignId/encyclopedia/mechanics/loading', as: BOTH },
  { path: '/campaigns/:campaignId/encyclopedia/mechanics/object-interaction', as: BOTH },
  { path: '/campaigns/:campaignId/encyclopedia/mechanics/spacing', as: BOTH },
  { path: '/campaigns/:campaignId/encyclopedia/mechanics/special-attacks', as: BOTH },
  { path: '/campaigns/:campaignId/encyclopedia/mechanics/magical-attacks', as: BOTH },
  { path: '/campaigns/:campaignId/encyclopedia/mechanics/damage-mitigation', as: BOTH },
  { path: '/campaigns/:campaignId/encyclopedia/spells/:spellId', as: BOTH },
  { path: '/campaigns/:campaignId/encyclopedia/items/:category/:itemId', as: BOTH },
  { path: '/worlds/:worldId/npcs', as: BOTH },
  { path: '/worlds/:worldId/npcs/:npcId', as: BOTH },
  { path: '/worlds/:worldId/organizations', as: BOTH },
  { path: '/worlds/:worldId/organizations/:organizationId', as: BOTH },
  { path: '/worlds/:worldId/locations', as: BOTH },
  { path: '/worlds/:worldId/locations/:locationId', as: BOTH },
  { path: '/worlds/:worldId/timeline', as: BOTH },
  { path: '/worlds/:worldId/campaign-time', as: BOTH },
  { path: '/worlds/:worldId/characters', as: BOTH },
  { path: '/worlds/:worldId/campaigns/:campaignId/characters/:characterId', as: BOTH, characters: CHARACTERS },
  { path: '/admin/feedback', as: GM }, // the e2e GM is also the admin
];

/** Paths in App.jsx the sweep deliberately does not visit, each with why. */
export const SKIPPED = {
  '/': 'a redirect to /campaigns, which is swept',
};

/**
 * Dialogs a route visit never opens. Each is a route plus the clicks that open it; the sweep then checks the open
 * dialog the same way as a page (it must fit the viewport and scroll inside it). A step is a Playwright locator
 * description: { role, name } or { testId } or { text }.
 */
export const DIALOGS = [
  {
    name: 'rest',
    path: '/campaigns/:campaignId/characters',
    as: 'gm',
    steps: [{ testId: 'select-all-btn' }, { testId: 'short-rest-btn' }],
  },
  {
    name: 'level-up',
    path: '/campaigns/:campaignId/characters/:characterId',
    character: 'barbarian',
    as: 'player',
    steps: [{ text: /Level Up Available/ }],
  },
  {
    name: 'sharing-picker',
    path: '/campaigns/:campaignId/sessions/:sessionId',
    as: 'gm',
    steps: [{ role: 'button', name: /^Visibility/ }],
  },
  {
    name: 'delete-confirm',
    path: '/campaigns/:campaignId/settings',
    as: 'gm',
    steps: [{ role: 'button', name: /Delete campaign/ }],
  },
];

// Every device class, as data (docs/systems/responsive.md › Devices). `touch` = a touchscreen (tap-target warnings,
// `pointer-coarse:` styles, the iPhone/iPad 16px text-box check); `mobile` = a phone (Chromium's isMobile).
//   phone           360 wide: the narrowest common phone (many Androids). The Pixel (412) and every iPhone (375–440)
//                   are wider, so passing here covers them.
//   phone-landscape a phone turned sideways: wide enough for the md layout (desktop sidebar), but only 390 tall.
//   tablet          iPad portrait.  laptop / monitor: mouse.
export const WIDTHS = [
  { name: 'phone', width: 360, height: 780, touch: true, mobile: true },
  { name: 'phone-landscape', width: 844, height: 390, touch: true, mobile: true },
  { name: 'tablet', width: 768, height: 1024, touch: true },
  { name: 'laptop', width: 1280, height: 800 },
  { name: 'monitor', width: 1920, height: 1080 },
];

/** Fill `:param` segments from the fixture. Returns null when the fixture lacks a value (reported, not crashed). */
export function fillPath(path, fx, extra = {}) {
  const values = {
    campaignId: fx.campaignId,
    worldId: fx.worldId,
    npcId: fx.npcId,
    locationId: fx.locationId,
    organizationId: fx.organizationId,
    sessionId: fx.sessionId,
    spellId: fx.spellId,
    className: fx.className,
    subclassName: fx.subclassName && encodeURIComponent(fx.subclassName),
    category: fx.item?.category,
    itemId: fx.item?.id,
    ...extra,
  };
  let missing = false;
  const filled = path.replace(/:([A-Za-z]+)/g, (_, key) => {
    const v = values[key];
    if (v === undefined || v === null) missing = true;
    return String(v);
  });
  return missing ? null : filled;
}

/** Every concrete visit of a route: one, one per character, or one per variant. */
export function expandRoute(route, fx) {
  if (route.variants) {
    return route.variants(fx).map(({ label, params }) => ({ label, url: fillPath(route.path, fx, params) }));
  }
  if (!route.characters) return [{ label: null, url: fillPath(route.path, fx) }];
  return route.characters(fx).map(({ label, id }) => ({ label, url: fillPath(route.path, fx, { characterId: id }) }));
}
