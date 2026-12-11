import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/shared/revealService', () => ({
  default: { getRevisions: vi.fn(), restoreRevision: vi.fn() },
}));

import revealService from '@/shared/revealService';
import RevisionHistory from './RevisionHistory';

const REVS = [
  { id: 3, editor_user_id: 7, editor_name: 'mira', created_at: '2026-12-10T10:00:00Z',
    snapshot: { id: 1, name: 'Bram', backstory: 'Born in a storm', languages: ['Dwarvish'], last_known_location_id: 4 } },
  { id: 2, editor_user_id: 1, editor_name: 'gm', created_at: '2026-12-09T10:00:00Z',
    snapshot: { id: 1, name: 'Bram', backstory: 'Born under the mountain' } },
  { id: 1, editor_user_id: null, editor_name: null, created_at: '2026-12-08T10:00:00Z',
    snapshot: { id: 1, name: 'Bram' } },
];

function renderHistory(props = {}) {
  return render(<RevisionHistory worldId={5} contentType="npc" contentId={9} isGm {...props} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  revealService.getRevisions.mockResolvedValue(REVS);
});

describe('RevisionHistory', () => {
  it('lists every version newest first with who saved it', async () => {
    renderHistory();
    expect(await screen.findByText('mira')).toBeTruthy();
    expect(revealService.getRevisions).toHaveBeenCalledWith(5, 'npc', 9);
    expect(screen.getByText('gm')).toBeTruthy();
    expect(screen.getByText('Before history was kept')).toBeTruthy();
    expect(screen.getByText('(current)')).toBeTruthy();
  });

  it('View shows what a version said, with the page labels and formatter', async () => {
    renderHistory({
      fieldLabels: { backstory: 'Backstory' },
      formatField: (k, v) => (k === 'last_known_location_id' ? `Place ${v}` : undefined),
    });
    await screen.findByText('mira');
    fireEvent.click(screen.getAllByRole('button', { name: 'View' })[0]);
    expect(screen.getByText('Backstory')).toBeTruthy();
    expect(screen.getByText('Born in a storm')).toBeTruthy();
    expect(screen.getByText('Dwarvish')).toBeTruthy();
    expect(screen.getByText('Place 4')).toBeTruthy();
  });

  it('the GM restores an older version (never the current one) and the page reloads', async () => {
    const onRestored = vi.fn();
    revealService.restoreRevision.mockResolvedValue([{ ...REVS[1], id: 4 }, ...REVS]);
    renderHistory({ onRestored });
    await screen.findByText('mira');
    const restores = screen.getAllByRole('button', { name: /Restore/ });
    expect(restores).toHaveLength(2); // the two older versions
    fireEvent.click(restores[0]);
    await waitFor(() => expect(revealService.restoreRevision).toHaveBeenCalledWith(5, 'npc', 9, 2));
    await waitFor(() => expect(onRestored).toHaveBeenCalled());
  });

  it('a player gets no Restore', async () => {
    renderHistory({ isGm: false });
    await screen.findByText('mira');
    expect(screen.queryByRole('button', { name: /Restore/ })).toBeNull();
  });

  it('shows the load error', async () => {
    revealService.getRevisions.mockRejectedValue({ response: { data: { detail: 'Not visible' } } });
    renderHistory();
    expect(await screen.findByText('Not visible')).toBeTruthy();
  });
});
