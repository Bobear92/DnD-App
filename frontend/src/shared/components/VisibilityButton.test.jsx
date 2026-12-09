import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import VisibilityButton from './VisibilityButton';

describe('VisibilityButton', () => {
  it('is a worded button named for its piece, and calls onClick', () => {
    const onClick = vi.fn();
    render(<VisibilityButton onClick={onClick} shared name="The Founding" />);
    const btn = screen.getByRole('button', { name: 'Visibility: The Founding' });
    expect(btn.textContent).toContain('Visibility');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('without a name is just "Visibility"', () => {
    render(<VisibilityButton onClick={() => {}} />);
    expect(screen.getByRole('button', { name: 'Visibility' })).toBeTruthy();
  });

  it('shows a green eye when shared and a struck eye when not (no share icon)', () => {
    const { container, rerender } = render(<VisibilityButton onClick={() => {}} shared />);
    expect(container.querySelector('svg').getAttribute('class')).toContain('lucide-eye');
    expect(container.querySelector('svg').getAttribute('class')).toContain('text-green-600');
    rerender(<VisibilityButton onClick={() => {}} shared={false} />);
    expect(container.querySelector('svg').getAttribute('class')).toContain('lucide-eye-off');
    expect(container.querySelector('svg').getAttribute('class')).not.toContain('share');
  });
});
