import { describe, it, expect } from 'vitest';
import { asPlayersSee } from './playerPreview';

const NPC = {
  id: 1, name: 'Olga', race: 'Elf', backstory: 'A spy', gm_notes: 'Watch her', is_shared: true,
  revealed_sections: ['identity', 'backstory'], shared_sections: ['identity'],
  section_fields: { identity: ['race'], backstory: ['description', 'backstory'] },
};

describe('asPlayersSee', () => {
  it('blanks the fields of a section shared with no one, and the GM notes', () => {
    const seen = asPlayersSee(NPC);
    expect(seen).toMatchObject({ name: 'Olga', race: 'Elf', backstory: null, gm_notes: null, revealed_sections: ['identity'] });
    expect(seen).not.toHaveProperty('description'); // a field the piece never had is not invented
    expect(NPC.backstory).toBe('A spy');
  });

  it('a piece shared with no one shows only its name, whatever sections were ticked', () => {
    expect(asPlayersSee({ ...NPC, is_shared: false })).toMatchObject({ name: 'Olga', race: null, revealed_sections: [] });
  });

  it('leaves a real player\'s piece alone', () => {
    const theirs = { ...NPC, is_shared: null, shared_sections: null, section_fields: null };
    expect(asPlayersSee(theirs)).toBe(theirs);
    expect(asPlayersSee(null)).toBeNull();
  });
});
