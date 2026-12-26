import { campaignFeatures, isWorldbuilding, rulesEnabled } from './campaignFeatures';

const KEYS = ['characters', 'encounters', 'encyclopedia', 'ruleSettings', 'npcCombatStats', 'sessionCharacters'];

describe('campaignFeatures', () => {
  it('turns every rules feature on for a full campaign', () => {
    const f = campaignFeatures({ campaign_mode: 'full' });
    KEYS.forEach(k => expect(f[k]).toBe(true));
  });

  it('turns every rules feature off in world-building mode', () => {
    const f = campaignFeatures({ campaign_mode: 'worldbuilding' });
    KEYS.forEach(k => expect(f[k]).toBe(false));
  });

  it('treats a campaign stored before the setting existed as full', () => {
    expect(campaignFeatures({}).characters).toBe(true);
    expect(campaignFeatures(null).encyclopedia).toBe(true);
    expect(isWorldbuilding(undefined)).toBe(false);
  });

  it('is on unless the build says exactly "false"', () => {
    expect(rulesEnabled()).toBe(true);
    vi.stubEnv('VITE_RULES_ENABLED', 'true');
    expect(rulesEnabled()).toBe(true);
    vi.unstubAllEnvs();
  });

  it('turns every rules feature off in a rules-off build, even for a full campaign or a world page (null)', () => {
    vi.stubEnv('VITE_RULES_ENABLED', 'false');
    for (const c of [{ campaign_mode: 'full' }, {}, null]) {
      const f = campaignFeatures(c);
      KEYS.forEach(k => expect(f[k]).toBe(false));
    }
    vi.unstubAllEnvs();
  });
});
