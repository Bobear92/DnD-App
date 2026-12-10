import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TypeNameToConfirmDialog, { describeCounts } from './TypeNameToConfirmDialog';

function renderDialog(props = {}) {
  const onConfirm = props.onConfirm || vi.fn().mockResolvedValue({ success: true });
  render(
    <TypeNameToConfirmDialog
      open
      onOpenChange={vi.fn()}
      title="Delete campaign"
      kind="campaign"
      name="Curse of the Ashen Crown"
      consequences={['2 characters', '1 session note']}
      {...props}
      onConfirm={onConfirm}
    />,
  );
  return { onConfirm };
}

const type = (value) => fireEvent.change(screen.getByTestId('confirm-delete-name'), { target: { value } });

describe('TypeNameToConfirmDialog', () => {
  it('lists what goes with it', () => {
    renderDialog();
    expect(screen.getByTestId('delete-consequences')).toHaveTextContent('2 characters');
    expect(screen.getByTestId('delete-consequences')).toHaveTextContent('1 session note');
  });

  it('keeps the delete button disabled until the exact name is typed', () => {
    renderDialog();
    const button = screen.getByTestId('confirm-delete');
    expect(button).toBeDisabled();
    for (const wrong of ['DELETE', 'curse of the ashen crown', 'Curse of the Ashen']) {
      type(wrong);
      expect(button).toBeDisabled();
    }
    type('  Curse of the Ashen Crown ');  // surrounding spaces are ignored, as on the server
    expect(button).toBeEnabled();
  });

  it('calls onConfirm with the typed name', async () => {
    const { onConfirm } = renderDialog();
    type('Curse of the Ashen Crown');
    fireEvent.click(screen.getByTestId('confirm-delete'));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('Curse of the Ashen Crown'));
  });

  it('shows the server error when the delete fails', async () => {
    renderDialog({ onConfirm: vi.fn().mockResolvedValue({ success: false, error: 'Delete failed' }) });
    type('Curse of the Ashen Crown');
    fireEvent.click(screen.getByTestId('confirm-delete'));
    expect(await screen.findByText('Delete failed')).toBeInTheDocument();
  });

  it('shows only the reason, with no name box, when the delete is blocked', () => {
    renderDialog({ blockedReason: 'Delete its 2 campaigns first.' });
    expect(screen.getByTestId('delete-blocked')).toHaveTextContent('Delete its 2 campaigns first.');
    expect(screen.queryByTestId('confirm-delete-name')).not.toBeInTheDocument();
    expect(screen.queryByTestId('confirm-delete')).not.toBeInTheDocument();
  });

  it('shows a loading line while the counts load', () => {
    renderDialog({ loading: true });
    expect(screen.getByText(/Checking what would be deleted/)).toBeInTheDocument();
    expect(screen.queryByTestId('confirm-delete')).not.toBeInTheDocument();
  });
});

describe('describeCounts', () => {
  it('keeps the non-zero counts and pluralises them', () => {
    expect(describeCounts([[1, 'character', 'characters'], [0, 'encounter', 'encounters'], [3, 'map', 'maps']]))
      .toEqual(['1 character', '3 maps']);
  });
});
