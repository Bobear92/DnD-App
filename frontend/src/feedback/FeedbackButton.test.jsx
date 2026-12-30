import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import FeedbackButton from './FeedbackButton';
import { DISCLOSURE } from './FeedbackDialog';
import feedbackService, { MAX_MESSAGE } from './feedbackService';

let mockUser = null;
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
vi.mock('@/campaigns/CampaignContext', () => ({
  useCampaign: () => ({ campaign: { id: 7, world_id: 3, userRole: 'player' } }),
}));
vi.mock('./feedbackService', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, default: { submit: vi.fn(), addScreenshot: vi.fn() } };
});

function renderAt(path = '/campaigns/7/characters/42') {
  return render(<MemoryRouter initialEntries={[path]}><FeedbackButton /></MemoryRouter>);
}

const openDialog = () => fireEvent.click(screen.getByRole('button', { name: /feedback/i }));
const typeMessage = (text) => fireEvent.change(screen.getByLabelText('Message'), { target: { value: text } });

describe('FeedbackButton', () => {
  beforeEach(() => {
    mockUser = { id: 1, username: 'player1' };
    feedbackService.submit.mockReset();
    feedbackService.addScreenshot.mockReset();
  });

  it('is not shown when logged out', () => {
    mockUser = null;
    renderAt('/login');
    expect(screen.queryByRole('button', { name: /feedback/i })).toBeNull();
  });

  it('opens a dialog that says what is sent with the message', () => {
    renderAt();
    openDialog();
    expect(screen.getByText(DISCLOSURE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /bug/i })).toHaveAttribute('aria-pressed', 'true');
  });

  it('says that an AI reads the message', () => {
    renderAt();
    openDialog();
    expect(screen.getByText(/An AI assistant helps sort feedback\. It reads your message, including any names in it, and details such as the page, your browser and any errors\./)).toBeInTheDocument();
  });

  it('sends the kind, message, ids and context of the page it was sent from', async () => {
    feedbackService.submit.mockResolvedValue({ id: 1, kind: 'suggestion' });
    renderAt('/campaigns/7/characters/42');
    openDialog();
    fireEvent.click(screen.getByRole('button', { name: /suggestion/i }));
    typeMessage('  Add a dark-vision toggle  ');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() => expect(feedbackService.submit).toHaveBeenCalledTimes(1));
    const payload = feedbackService.submit.mock.calls[0][0];
    expect(payload).toMatchObject({
      kind: 'suggestion', message: 'Add a dark-vision toggle', world_id: 3, campaign_id: 7, character_id: 42,
    });
    expect(payload.context).toMatchObject({ route: '/campaigns/7/characters/42', role: 'player' });
    expect(await screen.findByText(/your report was sent/i)).toBeInTheDocument();
    expect(screen.queryByText(DISCLOSURE)).toBeNull();
  });

  it('cannot send an empty message', () => {
    renderAt();
    openDialog();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    typeMessage('   ');
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('limits the message to 5,000 characters and counts them', () => {
    renderAt();
    openDialog();
    expect(screen.getByLabelText('Message')).toHaveAttribute('maxLength', String(MAX_MESSAGE));
    typeMessage('x'.repeat(12));
    expect(screen.getByText('12 / 5,000')).toBeInTheDocument();
  });

  it('keeps the message and says so when the hourly limit is hit', async () => {
    feedbackService.submit.mockRejectedValue({ response: { status: 429 } });
    renderAt();
    openDialog();
    typeMessage('It broke');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/try again later/i);
    expect(screen.getByLabelText('Message')).toHaveValue('It broke');
  });

  describe('screenshots', () => {
    const png = (name = 'shot.png', size = 10) => new File(['x'.repeat(size)], name, { type: 'image/png' });
    const paste = (...files) => fireEvent.paste(screen.getByLabelText('Message'), {
      clipboardData: { items: files.map((f) => ({ kind: 'file', type: f.type, getAsFile: () => f })) },
    });
    const pick = (...files) => fireEvent.change(screen.getByTestId('screenshot-input'), { target: { files } });
    const thumbs = () => screen.queryAllByRole('img', { name: /screenshot \d/i });

    it('a pasted image is added as a thumbnail, and can be removed', () => {
      renderAt();
      openDialog();
      paste(png());
      expect(thumbs()).toHaveLength(1);
      fireEvent.click(screen.getByRole('button', { name: 'Remove screenshot 1' }));
      expect(thumbs()).toHaveLength(0);
    });

    it('a text paste adds nothing', () => {
      renderAt();
      openDialog();
      fireEvent.paste(screen.getByLabelText('Message'), {
        clipboardData: { items: [{ kind: 'string', type: 'text/plain', getAsFile: () => null }] },
      });
      expect(thumbs()).toHaveLength(0);
    });

    it('takes at most three, and says so', () => {
      renderAt();
      openDialog();
      pick(png('a.png'), png('b.png'));
      paste(png('c.png'), png('d.png'));
      expect(thumbs()).toHaveLength(3);
      expect(screen.getByText(/at most 3 screenshots/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /add/i })).toBeDisabled();
    });

    it('refuses a non-image or an oversize file', () => {
      renderAt();
      openDialog();
      pick(new File(['<html>'], 'x.html', { type: 'text/html' }));
      expect(screen.getByText(/must be png, jpeg or webp/i)).toBeInTheDocument();
      pick(png('big.png', 5 * 1024 * 1024 + 1));
      expect(screen.getByText(/5 MB or smaller/i)).toBeInTheDocument();
      expect(thumbs()).toHaveLength(0);
    });

    it('uploads each to the report just sent, and still reports success when one fails', async () => {
      feedbackService.submit.mockResolvedValue({ id: 55, kind: 'bug' });
      feedbackService.addScreenshot.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('x'));
      renderAt();
      openDialog();
      const [a, b] = [png('a.png'), png('b.png')];
      pick(a, b);
      typeMessage('Broken');
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      expect(await screen.findByText(/one screenshot could not be attached/i)).toBeInTheDocument();
      expect(feedbackService.addScreenshot.mock.calls).toEqual([[55, a], [55, b]]);
    });
  });
});
