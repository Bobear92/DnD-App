import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/characters/characterService', () => ({ default: { moveCharacter: vi.fn() } }));
vi.mock('@/campaigns/worldService', () => ({ default: { getWorld: vi.fn() } }));
vi.mock('@/components/ui/select', () => ({
  Select: ({ onValueChange, children }) => (
    <div onClick={e => { const v = e.target.dataset.value; if (v) onValueChange(v); }}>{children}</div>
  ),
  SelectTrigger: ({ children }) => <div>{children}</div>,
  SelectValue: () => null,
  SelectContent: ({ children }) => <div>{children}</div>,
  SelectItem: ({ value, children }) => <button type="button" data-value={value}>{children}</button>,
}));

import characterService from '@/characters/characterService';
import worldService from '@/campaigns/worldService';
import MoveCharacterDialog from './MoveCharacterDialog';

const CHARACTER = { id: 7, name: 'Aldric', campaign_id: 1, world_id: 5 };
const WORLD = {
  id: 5, name: 'Yaara',
  campaigns: [
    { id: 1, name: 'Alpha', edition: '5e', status: 'ended' },
    { id: 2, name: 'Beta', edition: '5e', status: 'active' },
    { id: 3, name: 'Gamma', edition: '5.5e', status: 'active' },
  ],
};
const preview = (over = {}) => ({
  character_id: 7, from_campaign_id: 1, to_campaign_id: 2, blocked: null, warnings: [], moved: false, ...over,
});

function renderDialog(props = {}) {
  const onClose = vi.fn();
  const onMoved = vi.fn();
  render(<MoveCharacterDialog character={CHARACTER} onClose={onClose} onMoved={onMoved} {...props} />);
  return { onClose, onMoved };
}

beforeEach(() => {
  vi.clearAllMocks();
  worldService.getWorld.mockResolvedValue({ success: true, data: WORLD });
});

describe('MoveCharacterDialog', () => {
  it('offers the other campaigns of the character\'s world, not its own', async () => {
    renderDialog();
    expect(await screen.findByText('Beta · 5e')).toBeInTheDocument();
    expect(screen.getByText('Gamma · 5.5e')).toBeInTheDocument();
    expect(screen.queryByText(/Alpha/)).not.toBeInTheDocument();
    expect(worldService.getWorld).toHaveBeenCalledWith(5);
  });

  it('previews with a dry run, then moves', async () => {
    characterService.moveCharacter
      .mockResolvedValueOnce({ success: true, data: preview() })
      .mockResolvedValueOnce({ success: true, data: preview({ moved: true }) });
    const { onMoved } = renderDialog();
    fireEvent.click(await screen.findByText('Beta · 5e'));
    await waitFor(() => expect(characterService.moveCharacter).toHaveBeenCalledWith(7, 2, { dryRun: true }));
    const button = screen.getByRole('button', { name: 'Move' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(onMoved).toHaveBeenCalledWith(preview({ moved: true }), WORLD.campaigns[1]));
    expect(characterService.moveCharacter).toHaveBeenLastCalledWith(7, 2);
  });

  it('a blocked move shows the reason and cannot be confirmed', async () => {
    characterService.moveCharacter.mockResolvedValue({
      success: true, data: preview({ to_campaign_id: 3, blocked: 'Gamma plays 5.5e and Aldric was built for 5e.' }),
    });
    renderDialog();
    fireEvent.click(await screen.findByText('Gamma · 5.5e'));
    expect(await screen.findByTestId('move-blocked')).toHaveTextContent('Gamma plays 5.5e');
    expect(screen.getByRole('button', { name: 'Move' })).toBeDisabled();
    expect(characterService.moveCharacter).toHaveBeenCalledTimes(1);
  });

  it('warnings are listed and the button reads "Move anyway"', async () => {
    characterService.moveCharacter.mockResolvedValue({
      success: true, data: preview({ warnings: ["Race 'Skyborn' is Alpha homebrew; Beta has nothing by that name."] }),
    });
    renderDialog();
    fireEvent.click(await screen.findByText('Beta · 5e'));
    expect(await screen.findByTestId('move-warnings')).toHaveTextContent('Skyborn');
    expect(screen.getByRole('button', { name: 'Move anyway' })).toBeEnabled();
  });

  it('a world with no other campaign says so', async () => {
    worldService.getWorld.mockResolvedValue({ success: true, data: { ...WORLD, campaigns: [WORLD.campaigns[0]] } });
    renderDialog();
    expect(await screen.findByTestId('move-no-campaigns')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move' })).toBeDisabled();
  });

  it('shows the backend error when the move fails', async () => {
    characterService.moveCharacter
      .mockResolvedValueOnce({ success: true, data: preview() })
      .mockResolvedValueOnce({ success: false, error: 'Beta has ended; reopen it first.' });
    const { onMoved } = renderDialog();
    fireEvent.click(await screen.findByText('Beta · 5e'));
    const button = screen.getByRole('button', { name: 'Move' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(await screen.findByText('Beta has ended; reopen it first.')).toBeInTheDocument();
    expect(onMoved).not.toHaveBeenCalled();
  });
});
