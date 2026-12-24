import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import FeedbackAdminPage from './FeedbackAdminPage';
import feedbackService from '@/feedback/feedbackService';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => ({
  ...await vi.importActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));
vi.mock('@/feedback/feedbackService', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, default: { list: vi.fn(), get: vi.fn(), update: vi.fn(), remove: vi.fn() } };
});

const BUG = {
  id: 2, user_id: 5, user_name: 'player1', kind: 'bug', message: 'The sheet crashed when I levelled up',
  world_id: 3, world_name: 'Yaara', campaign_id: 7, campaign_name: 'Lost Mines',
  character_id: null, character_name: 'Thorin',
  context: { route: '/campaigns/7/characters/42', app_version: 'abc1234' },
  status: 'new', admin_note: null, created_at: '2026-12-15T20:00:00Z',
};
const IDEA = {
  id: 1, user_id: 6, user_name: 'gm2', kind: 'suggestion', message: 'Add a dark-vision toggle',
  world_id: null, world_name: null, campaign_id: null, campaign_name: null, character_id: null, character_name: null,
  context: {}, status: 'seen', admin_note: 'Maybe in Jan', created_at: '2026-12-14T10:00:00Z',
};

function renderPage() {
  return render(<MemoryRouter><FeedbackAdminPage /></MemoryRouter>);
}

const card = (id) => screen.getByTestId(`report-${id}`);

describe('FeedbackAdminPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    feedbackService.list.mockResolvedValue([BUG, IDEA]);
  });
  afterEach(() => vi.restoreAllMocks());

  it('lists the open reports with who, where, when, kind, message and context', async () => {
    renderPage();
    expect(await screen.findByText('The sheet crashed when I levelled up')).toBeInTheDocument();
    expect(feedbackService.list).toHaveBeenCalledWith(null);

    const bug = card(2);
    expect(within(bug).getByText('player1')).toBeInTheDocument();
    expect(within(bug).getByText('Bug')).toBeInTheDocument();
    expect(within(bug).getByText('Yaara')).toBeInTheDocument();
    expect(within(bug).getByText('Lost Mines')).toBeInTheDocument();
    expect(within(bug).getByText(/Context — \/campaigns\/7\/characters\/42/)).toBeInTheDocument();
    expect(within(bug).getByText(/"app_version": "abc1234"/)).toBeInTheDocument();
    expect(within(bug).getByRole('link', { name: 'Open this page' })).toHaveAttribute('href', '/campaigns/7/characters/42');

    expect(within(card(1)).getByText('Suggestion')).toBeInTheDocument();
    expect(within(card(1)).getByLabelText('Private note')).toHaveValue('Maybe in Jan');
  });

  it('keeps a deleted record\'s name and says it was deleted', async () => {
    renderPage();
    await screen.findByText('Thorin');
    expect(within(card(2)).getByText('(deleted)')).toBeInTheDocument();
  });

  it('says so when there are no reports', async () => {
    feedbackService.list.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByTestId('no-reports')).toBeInTheDocument();
  });

  it('shows an error when the reports cannot be loaded', async () => {
    feedbackService.list.mockRejectedValue({ response: { status: 403 } });
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i);
  });

  it('fetches by status when a filter is picked (Done shows the archive)', async () => {
    renderPage();
    await screen.findByText('Add a dark-vision toggle');
    feedbackService.list.mockResolvedValue([{ ...IDEA, status: 'done' }]);
    fireEvent.click(within(screen.getByRole('group', { name: 'Show' })).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(feedbackService.list).toHaveBeenLastCalledWith('done'));
    // Anchor on the refetched archive row, not on the old row vanishing (that also happens while loading).
    expect(await screen.findByText('Add a dark-vision toggle')).toBeInTheDocument();
    expect(screen.queryByText('The sheet crashed when I levelled up')).toBeNull();
  });

  it('marks a report Seen through PATCH and shows the new status', async () => {
    feedbackService.update.mockResolvedValue({ ...BUG, status: 'seen' });
    renderPage();
    await screen.findByText('The sheet crashed when I levelled up');
    const status = within(card(2)).getByRole('group', { name: 'Status' });
    expect(within(status).getByRole('button', { name: 'New' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(status).getByRole('button', { name: 'Seen' }));

    await waitFor(() => expect(feedbackService.update).toHaveBeenCalledWith(2, { status: 'seen' }));
    await waitFor(() => expect(within(status).getByRole('button', { name: 'Seen' })).toHaveAttribute('aria-pressed', 'true'));
  });

  it('archives a report marked Done out of the open view', async () => {
    feedbackService.update.mockResolvedValue({ ...BUG, status: 'done' });
    renderPage();
    await screen.findByText('The sheet crashed when I levelled up');
    fireEvent.click(within(card(2)).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByTestId('report-2')).toBeNull());
    expect(feedbackService.update).toHaveBeenCalledWith(2, { status: 'done' });
    expect(card(1)).toBeInTheDocument();
  });

  it('saves the private note, and an emptied note clears it', async () => {
    feedbackService.update.mockImplementation(async (id, patch) => ({ ...BUG, ...patch }));
    renderPage();
    await screen.findByText('The sheet crashed when I levelled up');
    // Re-query each time and click only once enabled: a reference taken before the edit can still be disabled on a
    // loaded CI runner, and the click then does nothing (failed once in CI, 2026-12-23).
    const save = () => within(card(2)).getByRole('button', { name: 'Save note' });
    expect(save()).toBeDisabled();

    fireEvent.change(within(card(2)).getByLabelText('Private note'), { target: { value: ' Fixed on main ' } });
    await waitFor(() => expect(save()).toBeEnabled());
    fireEvent.click(save());
    await waitFor(() => expect(feedbackService.update).toHaveBeenCalledWith(2, { admin_note: 'Fixed on main' }));
    // Saved: the box shows the stored (trimmed) note and there is nothing left to save.
    await waitFor(() => expect(within(card(2)).getByLabelText('Private note')).toHaveValue('Fixed on main'));
    await waitFor(() => expect(save()).toBeDisabled());

    fireEvent.change(within(card(2)).getByLabelText('Private note'), { target: { value: '' } });
    await waitFor(() => expect(save()).toBeEnabled());
    fireEvent.click(save());
    await waitFor(() => expect(feedbackService.update).toHaveBeenLastCalledWith(2, { admin_note: null }));
  });

  it('keeps a half-typed note when the card re-renders for something else, and takes a newly saved note', async () => {
    // Regression (2026-12-23): the box was reset by a useEffect that also ran after mount; when the cards mounted from
    // the async load React could run it late, wiping what the admin had typed.
    feedbackService.update.mockImplementation(async (id, patch) => ({ ...BUG, ...patch }));
    renderPage();
    await screen.findByText('The sheet crashed when I levelled up');
    const box = () => within(card(2)).getByLabelText('Private note');
    fireEvent.change(box(), { target: { value: 'half typed' } });
    // A status change re-renders the card with the same stored note (null): the typing stays.
    fireEvent.click(within(within(card(2)).getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Seen' }));
    await waitFor(() => expect(feedbackService.update).toHaveBeenCalledWith(2, { status: 'seen' }));
    await waitFor(() => expect(within(card(2)).getByRole('button', { name: 'Seen' })).toHaveAttribute('aria-pressed', 'true'));
    expect(box()).toHaveValue('half typed');
    // A note saved elsewhere (the PATCH returns a new stored note) replaces it.
    feedbackService.update.mockImplementation(async (id, patch) => ({ ...BUG, status: 'seen', admin_note: 'From the server', ...patch }));
    fireEvent.click(within(card(2)).getByRole('button', { name: 'New' }));
    await waitFor(() => expect(box()).toHaveValue('From the server'));
  });

  it('deletes only after confirming', async () => {
    feedbackService.remove.mockResolvedValue();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderPage();
    await screen.findByText('The sheet crashed when I levelled up');

    fireEvent.click(within(card(2)).getByRole('button', { name: /delete/i }));
    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/player1/));
    expect(feedbackService.remove).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    fireEvent.click(within(card(2)).getByRole('button', { name: /delete/i }));
    await waitFor(() => expect(screen.queryByTestId('report-2')).toBeNull());
    expect(feedbackService.remove).toHaveBeenCalledWith(2);
  });

  it('keeps the report and shows an error when a change fails', async () => {
    feedbackService.update.mockRejectedValue({ response: { status: 500 } });
    renderPage();
    await screen.findByText('The sheet crashed when I levelled up');
    fireEvent.click(within(card(2)).getByRole('button', { name: 'Done' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not save/i);
    expect(card(2)).toBeInTheDocument();
  });

  it('goes back to Your Worlds', async () => {
    renderPage();
    await screen.findByText('Add a dark-vision toggle');
    fireEvent.click(screen.getByRole('button', { name: /your worlds/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/campaigns');
  });

  describe('T4/T5 — screenshots, snapshot, recent errors', () => {
    const RICH = {
      ...BUG, id: 9, message: 'Rich report',
      screenshots: ['uploads/feedback/9/a.png', 'uploads/feedback/9/b.png'],
      snapshot_summary: { type: 'character', id: 42, name: 'Thorin' },
      context: {
        route: '/campaigns/7/characters/42',
        recent: {
          failed_requests: [{ method: 'PUT', path: '/api/characters/42', status: 500, at: '2026-12-15T20:00:00Z' }],
          errors: [{ source: 'render', message: 'TypeError: x is undefined', where: 'at Sheet', at: '2026-12-15T20:00:01Z' }],
        },
      },
    };

    it('shows screenshot thumbnails linking to the full image', async () => {
      feedbackService.list.mockResolvedValue([RICH]);
      renderPage();
      const img = await screen.findByRole('img', { name: 'Screenshot 1' });
      expect(img.getAttribute('src')).toMatch(/uploads\/feedback\/9\/a\.png$/);
      expect(img.closest('a').getAttribute('href')).toMatch(/uploads\/feedback\/9\/a\.png$/);
      expect(screen.getAllByRole('img', { name: /Screenshot/ })).toHaveLength(2);
    });

    it('loads the snapshot when opened, once', async () => {
      feedbackService.list.mockResolvedValue([RICH]);
      feedbackService.get.mockResolvedValue({ ...RICH, snapshot: { type: 'character', data: { name: 'Thorin', level: 4 } } });
      renderPage();
      const summary = await screen.findByText('What was on screen — Character: Thorin');
      expect(feedbackService.get).not.toHaveBeenCalled();
      const details = summary.closest('details');
      details.open = true;
      fireEvent(details, new Event('toggle'));
      expect(await screen.findByTestId('snapshot-data')).toHaveTextContent('"level": 4');
      fireEvent(details, new Event('toggle'));
      expect(feedbackService.get).toHaveBeenCalledTimes(1);
      expect(feedbackService.get).toHaveBeenCalledWith(9);
    });

    it('lists the recent failed calls and errors', async () => {
      feedbackService.list.mockResolvedValue([RICH]);
      renderPage();
      expect(await screen.findByText('Recent errors (2)')).toBeInTheDocument();
      expect(screen.getByText(/PUT \/api\/characters\/42 → 500/)).toBeInTheDocument();
      expect(screen.getByText(/TypeError: x is undefined/)).toBeInTheDocument();
    });

    it('shows none of them for a plain report', async () => {
      renderPage();
      await screen.findByText('The sheet crashed when I levelled up');
      expect(screen.queryByRole('img', { name: /Screenshot/ })).toBeNull();
      expect(screen.queryByText(/What was on screen/)).toBeNull();
      expect(screen.queryByText(/Recent errors/)).toBeNull();
    });
  });
});
