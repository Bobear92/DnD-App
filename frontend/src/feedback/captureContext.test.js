import { describe, it, expect, beforeEach } from 'vitest';
import { _resetRecentErrors, recordError, recordFailedRequest } from '@/lib/recentErrors';
import { captureContext, idsFromPath, APP_VERSION } from './captureContext';

const win = {
  innerWidth: 1280, innerHeight: 720,
  screen: { width: 1920, height: 1080 },
  navigator: { userAgent: 'TestAgent/1.0' },
  document: { title: 'D&D App' },
};
const campaign = { id: 7, world_id: 3, userRole: 'player' };

const NONE = { world_id: null, campaign_id: null, character_id: null, npc_id: null, location_id: null, organization_id: null, session_id: null };
const ids = (some) => ({ ...NONE, ...some });

describe('idsFromPath', () => {
  it('reads a campaign character sheet', () => {
    expect(idsFromPath('/campaigns/7/characters/42')).toEqual(ids({ campaign_id: 7, character_id: 42 }));
  });

  it('reads a world character sheet', () => {
    expect(idsFromPath('/worlds/3/campaigns/7/characters/42')).toEqual(ids({ world_id: 3, campaign_id: 7, character_id: 42 }));
  });

  it('reads a world page and a campaign sub-page', () => {
    expect(idsFromPath('/worlds/3/npcs')).toEqual(ids({ world_id: 3 }));
    expect(idsFromPath('/campaigns/7/encyclopedia/spells/5')).toEqual(ids({ campaign_id: 7 }));
  });

  it('names the record on screen for the snapshot: NPC, location, session — from a world or a campaign', () => {
    expect(idsFromPath('/worlds/3/npcs/9')).toEqual(ids({ world_id: 3, npc_id: 9 }));
    expect(idsFromPath('/campaigns/7/npcs/9')).toEqual(ids({ campaign_id: 7, npc_id: 9 }));
    expect(idsFromPath('/worlds/3/organizations/6')).toEqual(ids({ world_id: 3, organization_id: 6 }));
    expect(idsFromPath('/campaigns/7/organizations/6')).toEqual(ids({ campaign_id: 7, organization_id: 6 }));
    expect(idsFromPath('/worlds/3/locations/4')).toEqual(ids({ world_id: 3, location_id: 4 }));
    expect(idsFromPath('/campaigns/7/locations/4')).toEqual(ids({ campaign_id: 7, location_id: 4 }));
    expect(idsFromPath('/campaigns/7/sessions/12')).toEqual(ids({ campaign_id: 7, session_id: 12 }));
  });

  it('ignores what is not an id', () => {
    expect(idsFromPath('/campaigns/7/characters/new').character_id).toBeNull();
    expect(idsFromPath('/campaigns/7/sessions/new').session_id).toBeNull();
    expect(idsFromPath('/admin/x/npcs/9')).toEqual(ids({ npc_id: 9 })); // an unknown scope names no world/campaign
    expect(idsFromPath('/campaigns')).toEqual(NONE);
    expect(idsFromPath('/login')).toEqual(NONE);
  });
});

describe('captureContext', () => {
  it('sends the route, version, sizes and agent', () => {
    const { context } = captureContext({ location: { pathname: '/campaigns/7/npcs', search: '?q=x' }, campaign, win });
    expect(context).toMatchObject({
      route: '/campaigns/7/npcs?q=x',
      app_version: APP_VERSION,
      viewport: '1280x720',
      screen: '1920x1080',
      user_agent: 'TestAgent/1.0',
      page_title: 'D&D App',
    });
    expect(typeof context.sent_at).toBe('string');
  });

  it("fills the world from the selected campaign on that campaign's pages, with the role", () => {
    const out = captureContext({ location: { pathname: '/campaigns/7/characters/42' }, campaign, win });
    expect(out).toMatchObject({ world_id: 3, campaign_id: 7, character_id: 42 });
    expect(out.context.role).toBe('player');
  });

  it("does not borrow another campaign's world or role", () => {
    const out = captureContext({ location: { pathname: '/campaigns/8/npcs' }, campaign, win });
    expect(out).toMatchObject({ world_id: null, campaign_id: 8 });
    expect(out.context.role).toBeNull();
  });

  it("fills the campaign on a world page only when it is the selected campaign's world", () => {
    expect(captureContext({ location: { pathname: '/worlds/3/npcs' }, campaign, win }).campaign_id).toBe(7);
    expect(captureContext({ location: { pathname: '/worlds/4/npcs' }, campaign, win }).campaign_id).toBeNull();
  });

  it('takes nothing from a remembered campaign on the selection screen', () => {
    const out = captureContext({ location: { pathname: '/campaigns' }, campaign, win });
    expect(out).toMatchObject({ world_id: null, campaign_id: null, character_id: null });
    expect(out.context.role).toBeNull();
  });

  it('works with no campaign and no window', () => {
    const out = captureContext({ location: { pathname: '/worlds/3/timeline' }, campaign: null, win: null });
    expect(out).toMatchObject({ world_id: 3, campaign_id: null });
    expect(out.context.viewport).toBeNull();
  });

  it('stays well under the server cap (20 KB)', () => {
    const out = captureContext({ location: { pathname: '/campaigns/7/characters/42' }, campaign, win });
    expect(JSON.stringify(out.context).length).toBeLessThan(2000);
  });
});

describe('captureContext › recent errors', () => {
  beforeEach(() => _resetRecentErrors());

  it('attaches the recent failed calls and script errors', () => {
    recordFailedRequest({ config: { method: 'put', baseURL: 'http://api/api/characters', url: '/42?x=1' },
      response: { status: 500 } });
    recordError(new Error('boom'), 'render');
    const { context } = captureContext({ location: { pathname: '/campaigns/7' }, campaign, win });
    expect(context.recent.failed_requests).toEqual([
      expect.objectContaining({ method: 'PUT', path: '/api/characters/42', status: 500 }),
    ]);
    expect(context.recent.errors).toEqual([expect.objectContaining({ source: 'render', message: 'Error: boom' })]);
  });
});
