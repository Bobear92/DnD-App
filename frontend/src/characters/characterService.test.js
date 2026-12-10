import { describe, it, expect, vi, beforeEach } from 'vitest';

// axios.create() is called at import, so the mock must exist before characterService loads.
const put = vi.fn();
const post = vi.fn();
const get = vi.fn();
vi.mock('axios', () => ({
  default: { create: () => ({ get, put, post, interceptors: { request: { use: () => {} }, response: { use: () => {} } } }) },
}));

const { default: characterService, toUpdatePayload } = await import('./characterService');

beforeEach(() => {
  put.mockReset();
  put.mockResolvedValue({ data: { id: 1 } });
});

// The backend MERGES character_data (deploy ticket T5a): a missing key is kept, so a deliberate
// "clear this key" must be explicit. The sheet clears keys by setting them to undefined.
describe('toUpdatePayload', () => {
  it('turns top-level undefined character_data keys into character_data_remove', () => {
    const out = toUpdatePayload({ character_data: { current_hp: 5, hex_weapon_uid: undefined } });
    expect(out.character_data).toEqual({ current_hp: 5 });
    expect(out.character_data_remove).toEqual(['hex_weapon_uid']);
  });

  it('keeps null as a stored value (null is not a delete)', () => {
    const out = toUpdatePayload({ character_data: { subclass: null } });
    expect(out).toEqual({ character_data: { subclass: null } });
  });

  it('leaves nested undefined alone â€” nested values are replaced whole by the backend', () => {
    const inv = [{ uid: 'a', hand: undefined }];
    const out = toUpdatePayload({ character_data: { inventory: inv } });
    expect(out.character_data.inventory).toBe(inv);
    expect(out.character_data_remove).toBeUndefined();
  });

  it('passes updates without character_data through untouched', () => {
    const update = { level: 3 };
    expect(toUpdatePayload(update)).toBe(update);
  });

  it('merges with an explicit remove list and does not mutate the input', () => {
    const update = { character_data: { a: undefined, b: 1 }, character_data_remove: ['c', 'a'] };
    const out = toUpdatePayload(update);
    expect(out.character_data_remove.sort()).toEqual(['a', 'c']);
    expect(update.character_data).toHaveProperty('a');
  });
});

describe('characterService.updateCharacter', () => {
  it('sends the translated payload', async () => {
    await characterService.updateCharacter(7, { character_data: { x: undefined, y: 2 } });
    expect(put).toHaveBeenCalledWith('/7', { character_data: { y: 2 }, character_data_remove: ['x'] });
  });

  it('sends a plain update as-is', async () => {
    await characterService.updateCharacter(7, { level: 2 });
    expect(put).toHaveBeenCalledWith('/7', { level: 2 });
  });
});

// World vs campaign T6: the GM moves a character to another campaign of its world.
describe('characterService.moveCharacter', () => {
  beforeEach(() => post.mockReset());

  it('posts the target campaign, not a dry run by default', async () => {
    post.mockResolvedValue({ data: { moved: true, warnings: [] } });
    const result = await characterService.moveCharacter(7, 12);
    expect(post).toHaveBeenCalledWith('/7/move', { campaign_id: 12, dry_run: false });
    expect(result).toEqual({ success: true, data: { moved: true, warnings: [] } });
  });

  it('asks for a preview with dryRun', async () => {
    post.mockResolvedValue({ data: { moved: false, blocked: null, warnings: ['x'] } });
    await characterService.moveCharacter(7, 12, { dryRun: true });
    expect(post).toHaveBeenCalledWith('/7/move', { campaign_id: 12, dry_run: true });
  });
});


// T7: a player sees the world's characters across its campaigns, with those campaigns' settings.
describe('getWorldCharacters', () => {
  it('reads the world list', async () => {
    get.mockResolvedValue({ data: { characters: [{ id: 1 }], campaigns: [{ id: 2 }] } });
    const result = await characterService.getWorldCharacters(5);
    expect(get).toHaveBeenCalledWith('/world/5');
    expect(result).toEqual({ success: true, data: { characters: [{ id: 1 }], campaigns: [{ id: 2 }] } });
  });

  it('returns the backend detail on failure', async () => {
    get.mockRejectedValue({ response: { data: { detail: "You don't have access to this world" } } });
    expect(await characterService.getWorldCharacters(5))
      .toEqual({ success: false, error: "You don't have access to this world" });
  });
});
