import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import TimelinePage from './TimelinePage';

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock('../../settings/settingsService', () => ({
  default: {
    getCalendar: vi.fn(),
    createCalendar: vi.fn(),
    getEvents: vi.fn(),
    createEvent: vi.fn(),
    updateEvent: vi.fn(),
    deleteEvent: vi.fn(),
    createEra: vi.fn(),
    updateEra: vi.fn(),
    deleteEra: vi.fn(),
    getEventNpcs: vi.fn(),
    getEventLocations: vi.fn(),
    addEventNpc: vi.fn(),
    addEventLocation: vi.fn(),
    removeEventNpc: vi.fn(),
    removeEventLocation: vi.fn(),
  },
}));

vi.mock('../../npcs/npcService', () => ({
  default: { getNpcs: vi.fn() },
}));

vi.mock('../../locations/locationService', () => ({
  default: { getLocations: vi.fn() },
}));

vi.mock('../../sessions/sessionService', () => ({
  default: { listSessions: vi.fn() },
}));

vi.mock('../../campaigns/CampaignContext', () => ({
  useCampaign: vi.fn(),
}));

vi.mock('@/shared/revealService', () => ({
  default: { getGrants: vi.fn(), getGrantees: vi.fn(), setGrant: vi.fn() },
}));

vi.mock('@/organizations/organizationService', () => ({
  default: { getLinkedOrganizations: vi.fn(), getOrganizations: vi.fn() },
  mapEmblemUrl: (p) => p,
}));

// The history list has its own tests; here we only check who opens it and for which event.
vi.mock('@/shared/components/RevisionHistory', () => ({
  default: ({ worldId, contentType, contentId, isGm }) => (
    <div data-testid="revision-history" data-world={worldId} data-type={contentType} data-id={contentId}
      data-gm={String(isGm)} />
  ),
}));

import settingsService from '../../settings/settingsService';
import npcService from '../../npcs/npcService';
import locationService from '../../locations/locationService';
import sessionService from '../../sessions/sessionService';
import { useCampaign } from '../../campaigns/CampaignContext';
import organizationService from '@/organizations/organizationService';
import revealService from '@/shared/revealService';

// ── Fixtures ──────────────────────────────────────────────────────────────────

const ERA = { id: 1, name: 'Age of Kings', abbreviation: 'AK', direction: 'ascending', is_primary: true, is_current: true, is_shared: true, epoch_offset: 0, era_start_absolute: null, era_end_absolute: null };
const CALENDAR = { id: 1, world_id: 7, eras: [ERA], seasons: [], months: [], weekdays: [] };
const CALENDAR_WITH_MONTHS = {
  ...CALENDAR,
  months: [
    { id: 1, order_index: 1, name: 'Frostfall' },
    { id: 2, order_index: 2, name: null },
  ],
};

const POINT_EVENT = {
  id: 10, campaign_id: 1, title: 'The Founding', description: 'Year one.',
  era_id: 1, year: 1, month_order: null, day: null, absolute_year: 1,
  end_era_id: null, end_year: null, end_month_order: null, end_day: null, end_absolute_year: null,
  era_dates: [{ era_id: 1, era_name: 'Age of Kings', abbreviation: 'AK', year: 1, month_name: null, day: null, is_shared: true }],
  gm_notes: null, is_shared: true, created_at: '2026-01-01T00:00:00',
};

const SPAN_EVENT = {
  id: 11, campaign_id: 1, title: 'The Long War', description: 'Years of conflict.',
  era_id: 1, year: 100, month_order: null, day: null, absolute_year: 100,
  end_era_id: 1, end_year: 150, end_month_order: null, end_day: null, end_absolute_year: 150,
  era_dates: [{ era_id: 1, era_name: 'Age of Kings', abbreviation: 'AK', year: 100, month_name: null, day: null, is_shared: true }],
  gm_notes: 'Secret war notes.', is_shared: true, created_at: '2026-01-01T00:00:00',
};

const HIDDEN_EVENT = {
  id: 12, campaign_id: 1, title: 'Hidden Plot', description: null,
  era_id: null, year: null, month_order: null, day: null, absolute_year: null,
  end_era_id: null, end_year: null, end_month_order: null, end_day: null, end_absolute_year: null,
  era_dates: [],
  gm_notes: null, is_shared: false, created_at: '2026-01-01T00:00:00',
};

function renderPage(campaign = { id: 1, name: 'Test', userRole: 'gm' }, url = '/campaigns/1/timeline') {
  useCampaign.mockReturnValue({ campaign });
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/campaigns/:campaignId/timeline" element={<TimelinePage />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  npcService.getNpcs.mockResolvedValue([]);
  locationService.getLocations.mockResolvedValue([]);
  sessionService.listSessions.mockResolvedValue([]);
  settingsService.getEventNpcs.mockResolvedValue([]);
  settingsService.getEventLocations.mockResolvedValue([]);
  organizationService.getLinkedOrganizations.mockResolvedValue([]);
  organizationService.getOrganizations.mockResolvedValue([]);
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('TimelinePage — loading', () => {
  it('shows loading spinner initially', () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([]);
    renderPage();
    expect(document.querySelector('.animate-spin')).toBeTruthy();
  });
});

describe('TimelinePage — no calendar / no eras (landing)', () => {
  it('shows landing page when no calendar exists', async () => {
    settingsService.getCalendar.mockRejectedValue({ response: { status: 404 } });
    settingsService.getEvents.mockResolvedValue([]);
    renderPage();
    await waitFor(() => expect(screen.getByText('No Timeline Yet')).toBeInTheDocument());
  });

  it('shows GM set-up button in landing', async () => {
    settingsService.getCalendar.mockRejectedValue({ response: { status: 404 } });
    settingsService.getEvents.mockResolvedValue([]);
    renderPage();
    await waitFor(() => expect(screen.getByText('Set Up Timeline')).toBeInTheDocument());
  });

  it('shows player message when no timeline set up', async () => {
    settingsService.getCalendar.mockRejectedValue({ response: { status: 404 } });
    settingsService.getEvents.mockResolvedValue([]);
    renderPage({ id: 1, name: 'Test', userRole: 'player' });
    await waitFor(() => expect(screen.getByText(/GM hasn't set up/)).toBeInTheDocument());
  });
});

describe('TimelinePage — eras section', () => {
  it('shows era names and abbreviations', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([]);
    renderPage();
    await waitFor(() => expect(screen.getByText('Age of Kings')).toBeInTheDocument());
    expect(screen.getByText('(AK)')).toBeInTheDocument();
  });

  it('shows Add Era button for GM', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([]);
    renderPage();
    await waitFor(() => expect(screen.getByText('Add Era')).toBeInTheDocument());
  });

  it('hides Add Era button for player', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([]);
    renderPage({ id: 1, name: 'Test', userRole: 'player' });
    await waitFor(() => expect(screen.queryByText('Add Era')).not.toBeInTheDocument());
  });
});

describe('TimelinePage — point-in-time events', () => {
  it('renders event title and era dates', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([POINT_EVENT]);
    renderPage();
    await waitFor(() => expect(screen.getByText('The Founding')).toBeInTheDocument());
    // Multiple elements may show "1 AK" (era row + event card); just check at least one exists
    expect(screen.getAllByText(/1\s*AK/).length).toBeGreaterThan(0);
  });

  it('shows New Event button for GM', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([]);
    renderPage();
    await waitFor(() => expect(screen.getByText('New Event')).toBeInTheDocument());
  });

  it('hides New Event button for player', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([]);
    renderPage({ id: 1, name: 'Test', userRole: 'player' });
    await waitFor(() => expect(screen.queryByText('New Event')).not.toBeInTheDocument());
  });

  it('shows Not shared badge for unshared events (GM view)', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([HIDDEN_EVENT]);
    renderPage();
    await waitFor(() => expect(screen.getByText('Hidden Plot')).toBeInTheDocument());
    expect(screen.getByText('Not shared')).toBeInTheDocument();
  });
});

describe('TimelinePage — span events', () => {
  it('renders span event title', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([SPAN_EVENT]);
    renderPage();
    await waitFor(() => expect(screen.getByText('The Long War')).toBeInTheDocument());
  });

  it('shows Span badge for multi-day events', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([SPAN_EVENT]);
    renderPage();
    await waitFor(() => expect(screen.getByText('Span')).toBeInTheDocument());
  });

  it('shows end year in card', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([SPAN_EVENT]);
    renderPage();
    await waitFor(() => expect(screen.getByText(/150\s*AK/)).toBeInTheDocument());
  });
});

describe('TimelinePage — unknown date section', () => {
  it('shows events without absolute_year in unknown date section', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([HIDDEN_EVENT]);
    renderPage();
    await waitFor(() => expect(screen.getByText('Unknown Date')).toBeInTheDocument());
    expect(screen.getByText('Hidden Plot')).toBeInTheDocument();
  });

  it('does not show unknown date section when all events are dated', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([POINT_EVENT]);
    renderPage();
    await waitFor(() => expect(screen.getByText('The Founding')).toBeInTheDocument());
    expect(screen.queryByText('Unknown Date')).not.toBeInTheDocument();
  });
});

describe('TimelinePage — GM actions', () => {
  it('opens create event dialog on New Event click', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([]);
    renderPage();
    await waitFor(() => screen.getByText('New Event'));
    fireEvent.click(screen.getByText('New Event'));
    expect(screen.getByText('New Timeline Event')).toBeInTheDocument();
  });

  it('event dialog has start and end date fields', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([]);
    renderPage();
    await waitFor(() => screen.getByText('New Event'));
    fireEvent.click(screen.getByText('New Event'));
    expect(screen.getByText('Start Date')).toBeInTheDocument();
    expect(screen.getByText('End Date')).toBeInTheDocument();
  });

  it('opens edit dialog with existing event data', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([POINT_EVENT]);
    renderPage();
    await waitFor(() => screen.getByText('The Founding'));
    // Multiple Edit buttons may exist (era row + event card); click the event one
    const editButtons = screen.getAllByText('Edit');
    fireEvent.click(editButtons[editButtons.length - 1]);
    await waitFor(() => expect(screen.getByText('Edit Timeline Event')).toBeInTheDocument());
  });

  it('calls createEvent service with end date fields', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([]);
    settingsService.createEvent.mockResolvedValue({ ...SPAN_EVENT, id: 99 });
    renderPage();
    await waitFor(() => screen.getByText('New Event'));
    fireEvent.click(screen.getByText('New Event'));

    const titleInput = screen.getAllByRole('textbox')[0];
    fireEvent.change(titleInput, { target: { value: 'New Span' } });
    fireEvent.click(screen.getByText('Create'));

    await waitFor(() => expect(settingsService.createEvent).toHaveBeenCalledWith(
      '1',
      expect.objectContaining({ title: 'New Span' }),
    ));
  });
});

describe('TimelinePage — EndDateLabel fallback and detail', () => {
  it('shows "Span" badge when only end_day is set (no end_year)', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([
      { ...POINT_EVENT, end_day: 15 },
    ]);
    renderPage();
    await waitFor(() => expect(screen.getByText('The Founding')).toBeInTheDocument());
    expect(screen.getByText('Span')).toBeInTheDocument();
  });

  it('shows "Span" badge when only end_month_order is set', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([
      { ...POINT_EVENT, end_month_order: 3 },
    ]);
    renderPage();
    await waitFor(() => expect(screen.getByText('The Founding')).toBeInTheDocument());
    expect(screen.getByText('Span')).toBeInTheDocument();
  });

  it('does not show Span badge for pure point-in-time event (all end fields null)', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([POINT_EVENT]);
    renderPage();
    await waitFor(() => expect(screen.getByText('The Founding')).toBeInTheDocument());
    expect(screen.queryByText('Span')).not.toBeInTheDocument();
  });

  it('EndDateLabel falls back to start era abbreviation when end_era_id is null', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([
      { ...POINT_EVENT, end_era_id: null, end_year: 200, end_absolute_year: 200 },
    ]);
    renderPage();
    await waitFor(() => expect(screen.getByText('The Founding')).toBeInTheDocument());
    // effectiveEndEraId = null ?? era_id(1) = 1 → abbreviation "AK"; effectiveEndYear = 200 ?? 1 = 200
    expect(screen.getAllByText(/200\s*AK/).length).toBeGreaterThan(0);
  });

  it('EndDateLabel shows named month from calendarMonths', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR_WITH_MONTHS);
    settingsService.getEvents.mockResolvedValue([
      { ...SPAN_EVENT, end_month_order: 1 },
    ]);
    renderPage();
    await waitFor(() => expect(screen.getByText('The Long War')).toBeInTheDocument());
    expect(screen.getAllByText(/Frostfall/).length).toBeGreaterThan(0);
  });

  it('EndDateLabel shows "Month N" when calendar month has no name', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR_WITH_MONTHS);
    settingsService.getEvents.mockResolvedValue([
      { ...SPAN_EVENT, end_month_order: 2 },
    ]);
    renderPage();
    await waitFor(() => expect(screen.getByText('The Long War')).toBeInTheDocument());
    expect(screen.getAllByText(/Month 2/).length).toBeGreaterThan(0);
  });

  it('EndDateLabel shows end_day in prose format', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([
      { ...SPAN_EVENT, end_day: 7 },
    ]);
    renderPage();
    await waitFor(() => expect(screen.getByText('The Long War')).toBeInTheDocument());
    expect(screen.getAllByText(/7th day/).length).toBeGreaterThan(0);
  });
});

describe('TimelinePage — day ordinal format and year banner', () => {
  const EVENT_WITH_DAY = {
    ...POINT_EVENT, id: 20, title: 'Birth of the King',
    month_order: 1, day: 1,
    era_dates: [{ era_id: 1, abbreviation: 'AK', year: 500, month_name: 'Frostfall', day: 1, is_shared: true }],
    absolute_year: 500,
  };

  const EVENT_WITH_DAY_18 = {
    ...POINT_EVENT, id: 21, title: 'Battle of Feansfall',
    month_order: 2, day: 18,
    era_dates: [{ era_id: 1, abbreviation: 'AK', year: 501, month_name: 'Feansfall', day: 18, is_shared: true }],
    absolute_year: 501,
  };

  it('renders "The first day of Frostfall" for day=1 with month', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([EVENT_WITH_DAY]);
    renderPage();
    await waitFor(() => expect(screen.getByText('Birth of the King')).toBeInTheDocument());
    expect(screen.getByText('The first day of Frostfall')).toBeInTheDocument();
  });

  it('renders "The 18th day of Feansfall" for day=18 with month', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([EVENT_WITH_DAY_18]);
    renderPage();
    await waitFor(() => expect(screen.getByText('Battle of Feansfall')).toBeInTheDocument());
    expect(screen.getByText('The 18th day of Feansfall')).toBeInTheDocument();
  });

  it('shows year banner on center line for events with month/day', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([EVENT_WITH_DAY]);
    renderPage();
    await waitFor(() => expect(screen.getByText('Birth of the King')).toBeInTheDocument());
    expect(screen.getByText('500 AK')).toBeInTheDocument();
  });

  it('does not show year inline on card for detailed-date events', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([EVENT_WITH_DAY]);
    renderPage();
    await waitFor(() => expect(screen.getByText('Birth of the King')).toBeInTheDocument());
    // Year appears once in banner, NOT inside the card's EraDateList
    expect(screen.getAllByText('500 AK').length).toBe(1);
  });

  it('shows year inline on card for year-only events (no banner)', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([POINT_EVENT]);
    renderPage();
    await waitFor(() => expect(screen.getByText('The Founding')).toBeInTheDocument());
    // Year-only event: no banner, year shows directly in card
    expect(screen.getAllByText(/1\s*AK/).length).toBeGreaterThan(0);
  });
});

describe('TimelinePage — current date card', () => {
  const CALENDAR_WITH_DATE = {
    ...CALENDAR,
    current_era_id: 1,
    current_year: 3739,
    current_month_order: 1,
    current_day: 1,
    months: [{ id: 1, order_index: 1, name: 'Prógontḗ' }],
    days_per_month: 30,
  };

  it('shows Current Date card when calendar exists', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR_WITH_DATE);
    settingsService.getEvents.mockResolvedValue([]);
    renderPage();
    await waitFor(() => expect(screen.getByText('Current Date')).toBeInTheDocument());
  });

  it('formats date with prose ordinal day and era abbreviation', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR_WITH_DATE);
    settingsService.getEvents.mockResolvedValue([]);
    renderPage();
    await waitFor(() => expect(screen.getByText(/The first day of Prógontḗ/)).toBeInTheDocument());
    expect(screen.getByText(/3,739 AK/)).toBeInTheDocument();
  });

  it('shows "No current date set" when no date fields are set', async () => {
    settingsService.getCalendar.mockResolvedValue({ ...CALENDAR, days_per_month: 30 });
    settingsService.getEvents.mockResolvedValue([]);
    renderPage();
    await waitFor(() => expect(screen.getByText('Current Date')).toBeInTheDocument());
    expect(screen.getByText(/No current date set/)).toBeInTheDocument();
  });

  it('shows Save Date form for GM', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR_WITH_DATE);
    settingsService.getEvents.mockResolvedValue([]);
    renderPage();
    await waitFor(() => expect(screen.getByText('Advance Date')).toBeInTheDocument());
    expect(screen.getByText('Save Date')).toBeInTheDocument();
  });

  it('hides Save Date form for player', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR_WITH_DATE);
    settingsService.getEvents.mockResolvedValue([]);
    renderPage({ id: 1, name: 'Test', userRole: 'player' });
    await waitFor(() => expect(screen.getByText('Current Date')).toBeInTheDocument());
    expect(screen.queryByText('Save Date')).not.toBeInTheDocument();
  });

  it('calls updateCalendar on Save Date', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR_WITH_DATE);
    settingsService.getEvents.mockResolvedValue([]);
    settingsService.updateCalendar = vi.fn().mockResolvedValue(CALENDAR_WITH_DATE);
    renderPage();
    await waitFor(() => screen.getByText('Save Date'));
    fireEvent.click(screen.getByText('Save Date'));
    await waitFor(() => expect(settingsService.updateCalendar).toHaveBeenCalledWith(
      '1',
      expect.objectContaining({ current_year: 3739 }),
    ));
  });
});

describe('TimelinePage — Edit dialog pre-fills end date fields (regression: stale server bug)', () => {
  it('Edit dialog pre-fills end_year from span event', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([SPAN_EVENT]);
    renderPage();
    await waitFor(() => screen.getByText('The Long War'));
    const editButtons = screen.getAllByText('Edit');
    fireEvent.click(editButtons[editButtons.length - 1]);
    await waitFor(() => screen.getByText('Edit Timeline Event'));
    // SPAN_EVENT.end_year = 150 — the end year input must show 150
    expect(screen.getByDisplayValue('150')).toBeInTheDocument();
  });

  it('Edit dialog leaves end_year blank for point-in-time event', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([POINT_EVENT]);
    renderPage();
    await waitFor(() => screen.getByText('The Founding'));
    const editButtons = screen.getAllByText('Edit');
    fireEvent.click(editButtons[editButtons.length - 1]);
    await waitFor(() => screen.getByText('Edit Timeline Event'));
    // POINT_EVENT.end_year = null → form.end_year = '' — no input should display "150"
    expect(screen.queryByDisplayValue('150')).not.toBeInTheDocument();
    // Only the start year input should show "1"
    expect(screen.getAllByDisplayValue('1').length).toBe(1);
  });
});


// ── Sharing: eras and events are shared through grants (World vs campaign T4) ─────────────────────────────────────

describe('TimelinePage — sharing (grants)', () => {
  beforeEach(() => {
    revealService.getGrants.mockResolvedValue({ sections: [{ key: 'description', label: 'What happened' }], grants: [] });
    revealService.getGrantees.mockResolvedValue({ campaigns: [{ id: 1, name: 'Test', status: 'active' }], players: [] });
  });

  it("an event's share button opens the Shared with picker for that event, on the calendar's world", async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([POINT_EVENT]);
    renderPage();
    fireEvent.click(await screen.findByLabelText('Visibility: The Founding'));
    expect(await screen.findByTestId('reveal-control')).toBeInTheDocument();
    expect(revealService.getGrants).toHaveBeenCalledWith(7, 'timeline_event', 10);
  });

  it("an era's share button opens the picker for that era", async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([]);
    renderPage();
    fireEvent.click(await screen.findByLabelText('Visibility: Age of Kings'));
    expect(await screen.findByTestId('reveal-control')).toBeInTheDocument();
    expect(revealService.getGrants).toHaveBeenCalledWith(7, 'era', 1);
  });

  it('sharing an event from the picker clears its Not shared badge', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([{ ...POINT_EVENT, is_shared: false }]);
    revealService.setGrant.mockResolvedValue({
      sections: [], grants: [{ grantee_type: 'campaign', grantee_id: 1, name: 'Test', piece: true, sections: [] }],
    });
    renderPage();
    expect(await screen.findByText('Not shared')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Visibility: The Founding'));
    await screen.findByTestId('reveal-control');
    // Pick "Campaign: Test" in the add-grantee select (Radix select: open, then choose)
    fireEvent.click(screen.getByTestId('reveal-add'));
    fireEvent.click(await screen.findByRole('option', { name: 'Campaign: Test' }));
    await waitFor(() => expect(revealService.setGrant).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('Not shared')).not.toBeInTheDocument());
  });

  it('player view shows only what is shared with someone', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([POINT_EVENT, HIDDEN_EVENT]);
    renderPage();
    expect(await screen.findByText('Hidden Plot')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Player View'));
    await waitFor(() => expect(screen.queryByText('Hidden Plot')).not.toBeInTheDocument());
    expect(screen.getByText('The Founding')).toBeInTheDocument();
  });

  it("a real player's era dates carry no shared marker and still show", async () => {
    const playerEvent = {
      ...POINT_EVENT, is_shared: null,
      era_dates: POINT_EVENT.era_dates.map(d => ({ ...d, is_shared: null })),
    };
    settingsService.getCalendar.mockResolvedValue({ ...CALENDAR, eras: [{ ...ERA, is_shared: null }] });
    settingsService.getEvents.mockResolvedValue([playerEvent]);
    renderPage({ id: 1, name: 'Test', userRole: 'player' });
    expect(await screen.findByText('The Founding')).toBeInTheDocument();
    expect(screen.getAllByText(/1\s*AK/).length).toBeGreaterThan(0);
  });

  it('the new event form has no visibility box and sends no flag', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([]);
    settingsService.createEvent.mockResolvedValue({ id: 50 });
    renderPage();
    fireEvent.click(await screen.findByText('New Event'));
    expect(await screen.findByText(/shared with no one/)).toBeInTheDocument();
    expect(screen.queryByText('Visible to players')).not.toBeInTheDocument();
  });
});

// ── A player edits and deletes the events they may (player legends T4) ───────────────────────────────────────────

describe('TimelinePage — a player\'s own events', () => {
  const PLAYER = { id: 1, name: 'Test', userRole: 'player' };
  const MINE = { ...POINT_EVENT, is_shared: null, can_edit: true, can_delete: true,
    editable_fields: ['day', 'era_id', 'title', 'year'] };
  const THEIRS = { ...SPAN_EVENT, is_shared: null, gm_notes: null, can_edit: false, can_delete: false,
    editable_fields: [] };

  beforeEach(() => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([MINE, THEIRS]);
  });

  it('shows Edit and Delete only on the events the server says they may change — and never Visibility', async () => {
    renderPage(PLAYER);
    await screen.findByText('The Founding');
    expect(screen.getAllByText('Edit')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Delete The Founding' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete The Long War' })).toBeNull();
    expect(screen.queryByText('Visibility')).toBeNull();
  });

  it('the edit dialog holds only the fields they may change, and saves through the same update', async () => {
    settingsService.updateEvent.mockResolvedValue({});
    renderPage(PLAYER);
    await screen.findByText('The Founding');
    fireEvent.click(screen.getByText('Edit'));
    await screen.findByText('Edit Timeline Event');
    expect(screen.queryByPlaceholderText('What happened?')).toBeNull(); // the description section is not theirs
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(settingsService.updateEvent).toHaveBeenCalled());
    const payload = settingsService.updateEvent.mock.calls[0][2];
    expect(payload.title).toBe('The Founding');
    expect(payload).not.toHaveProperty('description');
  });

  it('deletes after a confirm, and shows the server\'s refusal', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    settingsService.deleteEvent.mockRejectedValue({ response: { data: { detail: 'Someone else has changed this event' } } });
    renderPage(PLAYER);
    await screen.findByText('The Founding');
    fireEvent.click(screen.getByRole('button', { name: 'Delete The Founding' }));
    expect(await screen.findByText(/Someone else has changed this event/)).toBeInTheDocument();
    expect(settingsService.deleteEvent).toHaveBeenCalledWith('1', 10);
    window.confirm.mockRestore();
  });

  it('a GM previewing player view gets no controls, even though the server lets the GM edit everything', async () => {
    settingsService.getEvents.mockResolvedValue([{ ...POINT_EVENT, can_edit: true, can_delete: true }]);
    renderPage();
    await screen.findByText('The Founding');
    fireEvent.click(screen.getByRole('button', { name: /player view/i }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Delete The Founding' })).toBeNull());
  });

  it('?event= — linked from a sheet or an NPC — opens that event', async () => {
    renderPage(PLAYER, '/campaigns/1/timeline?event=10');
    await screen.findByText('The Founding');
    await waitFor(() => expect(settingsService.getEventNpcs).toHaveBeenCalledWith('1', 10));
    expect(settingsService.getEventNpcs).not.toHaveBeenCalledWith('1', 11);
  });
});

describe('TimelinePage — organizations of an event', () => {
  it.each(['gm', 'player'])('an opened event lists them (%s)', async (userRole) => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([POINT_EVENT]);
    organizationService.getLinkedOrganizations.mockResolvedValue([{
      id: 1, description: 'Founded here', is_shared: userRole === 'gm' ? true : null,
      organization: { id: 5, name: 'The Ashen Hand' },
    }]);
    renderPage({ id: 1, name: 'Test', userRole }, '/campaigns/1/timeline?event=10');
    expect(await screen.findByRole('link', { name: 'The Ashen Hand' })).toHaveAttribute('href', '/campaigns/1/organizations/5');
    expect(organizationService.getLinkedOrganizations).toHaveBeenCalledWith('1', 'timeline_event', 10);
  });
});

describe('TimelinePage — event history (player legends T4 QA)', () => {
  it('the GM opens any event\'s history, with Restore', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([POINT_EVENT]);
    renderPage();
    await screen.findByText('The Founding');
    fireEvent.click(screen.getByRole('button', { name: 'History of The Founding' }));
    const history = await screen.findByTestId('revision-history');
    expect(history).toHaveAttribute('data-world', '7');
    expect(history).toHaveAttribute('data-type', 'timeline_event');
    expect(history).toHaveAttribute('data-id', '10');
    expect(history).toHaveAttribute('data-gm', 'true');
  });

  it('a player reads the history of an event they can edit, and of no other', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([
      { ...POINT_EVENT, is_shared: null, can_edit: true, can_delete: false, editable_fields: ['title'] },
      { ...SPAN_EVENT, is_shared: null, gm_notes: null, can_edit: false, can_delete: false, editable_fields: [] },
    ]);
    renderPage({ id: 1, name: 'Test', userRole: 'player' });
    await screen.findByText('The Founding');
    expect(screen.queryByRole('button', { name: 'History of The Long War' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'History of The Founding' }));
    expect(await screen.findByTestId('revision-history')).toHaveAttribute('data-gm', 'false');
  });
});

describe('TimelinePage — loose dates: Before / After / c. (Robert, 2026-12-17)', () => {
  beforeEach(() => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
  });

  it('a "before" event reads "Before 1 AK" on its card', async () => {
    settingsService.getEvents.mockResolvedValue([{ ...POINT_EVENT, date_qualifier: 'before' }]);
    renderPage();
    await screen.findByText('The Founding');
    expect(screen.getByTestId('event-date')).toHaveTextContent(/^Before 1 AK$/);
  });

  it('"around" reads "c. 1 AK"; "on" has no prefix', async () => {
    settingsService.getEvents.mockResolvedValue([
      { ...POINT_EVENT, date_qualifier: 'around' },
      { ...POINT_EVENT, id: 11, title: 'Exact', date_qualifier: 'on' },
    ]);
    renderPage();
    await screen.findByText('Exact');
    const texts = screen.getAllByTestId('event-date').map(el => el.textContent);
    expect(texts).toEqual(['c. 1 AK', '1 AK']);
  });

  it('the form shows Timing; a new event is sent "on"', async () => {
    settingsService.getEvents.mockResolvedValue([]);
    settingsService.createEvent.mockResolvedValue({ ...POINT_EVENT, id: 99 });
    renderPage();
    fireEvent.click(await screen.findByText('New Event'));
    expect(screen.getByText('Timing')).toBeInTheDocument();
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Seeding' } });
    fireEvent.click(screen.getByText('Create'));
    await waitFor(() => expect(settingsService.createEvent).toHaveBeenCalledWith(
      '1', expect.objectContaining({ title: 'Seeding', date_qualifier: 'on' }),
    ));
  });

  it('editing a "before" event keeps it "before"', async () => {
    settingsService.getEvents.mockResolvedValue([{ ...POINT_EVENT, date_qualifier: 'before', can_edit: true }]);
    settingsService.updateEvent.mockResolvedValue({});
    renderPage();
    await screen.findByText('The Founding');
    fireEvent.click(within(document.getElementById('timeline-event-10')).getByText('Edit'));
    await screen.findByText('Edit Timeline Event');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(settingsService.updateEvent).toHaveBeenCalled());
    expect(settingsService.updateEvent.mock.calls[0][2].date_qualifier).toBe('before');
  });
});
