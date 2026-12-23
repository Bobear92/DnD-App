// Responsive close-out (docs/tickets/responsive-design.md T13, tap-target call 2026-12-23): on a touchscreen every
// shared Button, tab and sidebar link is at least 40px to tap. Done with `pointer-coarse:min-h-10 / min-w-10`, so a
// mouse layout is untouched and a call site that shrinks a button (`h-7 w-7`) is still lifted on touch: min-height beats
// height, and tailwind-merge keeps the variant class beside the call site's own size. These tests pin that.
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Select, SelectTrigger, SelectValue } from '@/components/ui/select';

const TOUCH_H = 'pointer-coarse:min-h-10';
const TOUCH_W = 'pointer-coarse:min-w-10';

describe('touch tap targets', () => {
  it.each([
    ['default', {}],
    ['sm', { size: 'sm' }],
    ['icon', { size: 'icon' }],
    ['a call site that shrinks it', { size: 'sm', className: 'h-7 w-7 p-0' }],
    ['a link button', { variant: 'link', className: 'h-auto p-0' }],
  ])('Button (%s) is at least 40×40 on touch', (_, props) => {
    render(<Button {...props}>x</Button>);
    const cls = screen.getByRole('button').className.split(/\s+/);
    expect(cls).toContain(TOUCH_H);
    expect(cls).toContain(TOUCH_W);
  });

  it('a text input that a call site shrinks (h-8) is still 40px tall on touch', () => {
    render(<Input aria-label="n" className="h-8 text-xs" />);
    const cls = screen.getByLabelText('n').className.split(/\s+/);
    expect(cls).toContain(TOUCH_H);
    expect(cls).toContain('h-8');
  });

  it('a select that a call site shrinks (h-8) is still 40px tall on touch', () => {
    render(<Select><SelectTrigger aria-label="s" className="h-8 text-xs"><SelectValue /></SelectTrigger></Select>);
    const cls = screen.getByLabelText('s').className.split(/\s+/);
    expect(cls).toContain(TOUCH_H);
    expect(cls).toContain('h-8');
  });

  it('a tab trigger is 40px tall on touch, and its list grows to hold it (min, so a wrapping list still wraps)', () => {
    render(
      <Tabs defaultValue="a">
        <TabsList className="h-auto flex-wrap"><TabsTrigger value="a" className="py-1 text-xs">A</TabsTrigger></TabsList>
      </Tabs>,
    );
    expect(screen.getByRole('tab').className.split(/\s+/)).toContain(TOUCH_H);
    const list = screen.getByRole('tablist').className.split(/\s+/);
    expect(list).toContain('pointer-coarse:min-h-12');
    expect(list).toContain('h-auto');
  });

  it('the sidebar links and its collapse toggle are 40px on touch, and the toggle fits the collapsed sidebar', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../shared/components/layout/Sidebar.jsx'), 'utf8');
    expect(src).toMatch(/'flex items-center gap-3 px-3 py-2 pointer-coarse:min-h-10/);
    // 20px icon + p-2.5 = 40px; the w-14 (56px) collapsed rail leaves 40px only with px-2 on touch.
    expect(src).toMatch(/p-1\.5 pointer-coarse:p-2\.5 rounded-md/);
    expect(src).toMatch(/h-14 px-3 pointer-coarse:px-2/);
  });
});
