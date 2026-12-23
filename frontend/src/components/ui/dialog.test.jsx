import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from './dialog';

// Responsive T6 (docs/tickets/responsive-design.md): every DialogContent in the app (~40 call sites) gets its phone
// fit from here. jsdom applies no CSS, so the classes are pinned; the Playwright sweep checks the real result.
function renderDialog(className) {
  render(
    <Dialog open>
      <DialogContent className={className}>
        <DialogTitle>Title</DialogTitle>
        <DialogDescription>Body</DialogDescription>
      </DialogContent>
    </Dialog>,
  );
  return screen.getByRole('dialog');
}

describe('DialogContent — fits a phone screen', () => {
  it('leaves a margin at the sides of a phone instead of running edge to edge', () => {
    const d = renderDialog();
    expect(d).toHaveClass('w-[calc(100%-1rem)]', 'max-w-lg', 'rounded-lg');
    expect(d).not.toHaveClass('w-full');
  });

  it('is never taller than the screen and scrolls inside itself, so its buttons stay reachable', () => {
    const d = renderDialog();
    expect(d).toHaveClass('max-h-[calc(100dvh-2rem)]', 'overflow-y-auto');
  });

  it('lets a call site keep its own width, height and overflow', () => {
    const d = renderDialog('max-w-2xl max-h-[85vh] overflow-hidden');
    expect(d).toHaveClass('max-w-2xl', 'max-h-[85vh]', 'overflow-hidden');
    expect(d).not.toHaveClass('max-w-lg');
    expect(d).not.toHaveClass('max-h-[calc(100dvh-2rem)]');
    expect(d).not.toHaveClass('overflow-y-auto');
  });

  it('has a 40px close button, tucked into the corner', () => {
    renderDialog();
    const close = screen.getByRole('button', { name: 'Close' });
    expect(close).toHaveClass('h-10', 'w-10', 'right-2', 'top-2');
  });
});
