import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';

// iPhone Safari zooms the page in when a text box under 16px is focused (found by the WebKit sweep, T13): ~140 call
// sites pass `text-sm`/`text-xs` to Input/Textarea. One unlayered rule in index.css sets every text box to 16px
// below `md` and on any touchscreen (phone-landscape, iPad). It must stay OUTSIDE any @layer, or Tailwind's utilities layer beats it and the zoom comes back.
describe('iPhone focus-zoom rule', () => {
  const css = readFileSync(resolve(__dirname, '../index.css'), 'utf-8');
  const at = css.indexOf('@media (max-width: 767.98px), (pointer: coarse)');

  it('index.css sets text boxes to 16px below md AND on any touchscreen (a phone sideways is wider than md)', () => {
    expect(at).toBeGreaterThan(-1);
    const block = css.slice(at, css.indexOf('}\n}', at));
    for (const sel of ['input:not([type=checkbox])', 'textarea', 'select', '[contenteditable=true]']) expect(block).toContain(sel);
    expect(block).toMatch(/font-size:\s*16px/);
  });

  it('the rule is not inside an @layer (unlayered beats Tailwind utilities)', () => {
    let depth = 0;
    let layerDepth = null;
    for (let i = 0; i < at; i++) {
      if (css.startsWith('@layer', i) && layerDepth === null) layerDepth = depth;
      if (css[i] === '{') depth++;
      if (css[i] === '}') { depth--; if (layerDepth !== null && depth === layerDepth) layerDepth = null; }
    }
    expect(depth).toBe(0);
    expect(layerDepth).toBeNull();
  });
});
