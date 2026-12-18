import { describe, it, expect } from 'vitest';
import { DATE_QUALIFIERS, dateQualifierPrefix } from './dateQualifier';

describe('dateQualifier', () => {
  it('offers exactly the values the backend accepts', () => {
    expect(DATE_QUALIFIERS.map(q => q.value)).toEqual(['on', 'before', 'after', 'around']);
  });

  it('prefixes a loose date, never an exact one', () => {
    expect(dateQualifierPrefix('before')).toBe('Before ');
    expect(dateQualifierPrefix('after')).toBe('After ');
    expect(dateQualifierPrefix('around')).toBe('c. ');
    expect(dateQualifierPrefix('on')).toBe('');
    expect(dateQualifierPrefix(undefined)).toBe('');
    expect(dateQualifierPrefix('sometime')).toBe('');
  });
});
