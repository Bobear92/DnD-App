import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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
    reorderEvents: vi.fn(),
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

describe('TimelinePage — events shared but no era (Robert, 2026-12-28)', () => {
  it('a player still gets the events, not "No Timeline Yet"', async () => {
    settingsService.getCalendar.mockResolvedValue({ ...CALENDAR, eras: [] });
    settingsService.getEvents.mockResolvedValue([{ ...POINT_EVENT, era_dates: [], is_shared: null }]);
    renderPage({ id: 1, name: 'Test', userRole: 'player' });
    expect(await screen.findByText('The Founding')).toBeInTheDocument();
    expect(screen.queryByText('No Timeline Yet')).toBeNull();
    expect(screen.queryByText(/Eras \(/)).toBeNull();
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
    await waitFor(() => expect(screen.getByText('The Founding', { selector: 'p' })).toBeInTheDocument());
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
    await waitFor(() => expect(screen.getByText('The Long War', { selector: 'p' })).toBeInTheDocument());
  });

  it('shows Span badge for multi-day events', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([SPAN_EVENT]);
    renderPage();
    await waitFor(() => expect(screen.getByText('Span')).toBeInTheDocument());
  });

  it('shows the end year', async () => {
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
    await waitFor(() => expect(screen.getByText('The Founding', { selector: 'p' })).toBeInTheDocument());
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
    await waitFor(() => screen.getByText('The Founding', { selector: 'p' }));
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
    await waitFor(() => expect(screen.getByText('The Founding', { selector: 'p' })).toBeInTheDocument());
    expect(screen.getByText('Span')).toBeInTheDocument();
  });

  it('shows "Span" badge when only end_month_order is set', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([
      { ...POINT_EVENT, end_month_order: 3 },
    ]);
    renderPage();
    await waitFor(() => expect(screen.getByText('The Founding', { selector: 'p' })).toBeInTheDocument());
    expect(screen.getByText('Span')).toBeInTheDocument();
  });

  it('does not show Span badge for pure point-in-time event (all end fields null)', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([POINT_EVENT]);
    renderPage();
    await waitFor(() => expect(screen.getByText('The Founding', { selector: 'p' })).toBeInTheDocument());
    expect(screen.queryByText('Span')).not.toBeInTheDocument();
  });

  it('EndDateLabel falls back to start era abbreviation when end_era_id is null', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([
      { ...POINT_EVENT, end_era_id: null, end_year: 200, end_absolute_year: 200 },
    ]);
    renderPage();
    await waitFor(() => expect(screen.getByText('The Founding', { selector: 'p' })).toBeInTheDocument());
    // effectiveEndEraId = null ?? era_id(1) = 1 → abbreviation "AK"; effectiveEndYear = 200 ?? 1 = 200
    expect(screen.getAllByText(/200\s*AK/).length).toBeGreaterThan(0);
  });

  it('EndDateLabel shows named month from calendarMonths', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR_WITH_MONTHS);
    settingsService.getEvents.mockResolvedValue([
      { ...SPAN_EVENT, end_month_order: 1 },
    ]);
    renderPage();
    await waitFor(() => expect(screen.getByText('The Long War', { selector: 'p' })).toBeInTheDocument());
    expect(screen.getAllByText(/Frostfall/).length).toBeGreaterThan(0);
  });

  it('EndDateLabel shows "Month N" when calendar month has no name', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR_WITH_MONTHS);
    settingsService.getEvents.mockResolvedValue([
      { ...SPAN_EVENT, end_month_order: 2 },
    ]);
    renderPage();
    await waitFor(() => expect(screen.getByText('The Long War', { selector: 'p' })).toBeInTheDocument());
    expect(screen.getAllByText(/Month 2/).length).toBeGreaterThan(0);
  });

  it('EndDateLabel shows end_day in prose format', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([
      { ...SPAN_EVENT, end_day: 7 },
    ]);
    renderPage();
    await waitFor(() => expect(screen.getByText('The Long War', { selector: 'p' })).toBeInTheDocument());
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
    await waitFor(() => expect(screen.getByText('The Founding', { selector: 'p' })).toBeInTheDocument());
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
    await waitFor(() => screen.getByText('The Long War', { selector: 'p' }));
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
    await waitFor(() => screen.getByText('The Founding', { selector: 'p' }));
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
    expect(screen.getByText('The Founding', { selector: 'p' })).toBeInTheDocument();
  });

  it("a real player's era dates carry no shared marker and still show", async () => {
    const playerEvent = {
      ...POINT_EVENT, is_shared: null,
      era_dates: POINT_EVENT.era_dates.map(d => ({ ...d, is_shared: null })),
    };
    settingsService.getCalendar.mockResolvedValue({ ...CALENDAR, eras: [{ ...ERA, is_shared: null }] });
    settingsService.getEvents.mockResolvedValue([playerEvent]);
    renderPage({ id: 1, name: 'Test', userRole: 'player' });
    expect(await screen.findByText('The Founding', { selector: 'p' })).toBeInTheDocument();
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
    await screen.findByText('The Founding', { selector: 'p' });
    expect(screen.getAllByText('Edit')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Delete The Founding' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete The Long War' })).toBeNull();
    expect(screen.queryByText('Visibility')).toBeNull();
  });

  it('the edit dialog holds only the fields they may change, and saves through the same update', async () => {
    settingsService.updateEvent.mockResolvedValue({});
    renderPage(PLAYER);
    await screen.findByText('The Founding', { selector: 'p' });
    fireEvent.click(screen.getByText('Edit'));
    await screen.findByText('Edit Timeline Event');
    expect(screen.queryByLabelText(/GM Notes/)).toBeNull();
    expect(screen.queryByLabelText('End Year')).toBeNull();
    expect(screen.queryByPlaceholderText('What happened?')).toBeNull(); // the description section is not theirs
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(settingsService.updateEvent).toHaveBeenCalled());
    const payload = settingsService.updateEvent.mock.calls[0][2];
    expect(payload.title).toBe('The Founding');
    expect(payload).not.toHaveProperty('description');
    expect(payload).not.toHaveProperty('gm_notes');
    expect(payload).not.toHaveProperty('end_description');
    expect(payload.year).toBe(1);
    expect(payload).not.toHaveProperty('end_year'); // the end is not shared with them: neither shown nor sent
  });

  it('deletes after a confirm, and shows the server\'s refusal', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    settingsService.deleteEvent.mockRejectedValue({ response: { data: { detail: 'Someone else has changed this event' } } });
    renderPage(PLAYER);
    await screen.findByText('The Founding', { selector: 'p' });
    fireEvent.click(screen.getByRole('button', { name: 'Delete The Founding' }));
    expect(await screen.findByText(/Someone else has changed this event/)).toBeInTheDocument();
    expect(screen.getByText('The Founding')).toBeInTheDocument(); // the timeline stays
    expect(settingsService.deleteEvent).toHaveBeenCalledWith('1', 10);
    window.confirm.mockRestore();
  });

  it('a GM previewing player view gets no controls, even though the server lets the GM edit everything', async () => {
    settingsService.getEvents.mockResolvedValue([{ ...POINT_EVENT, can_edit: true, can_delete: true }]);
    renderPage();
    await screen.findByText('The Founding', { selector: 'p' });
    fireEvent.click(screen.getByRole('button', { name: /player view/i }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Delete The Founding' })).toBeNull());
  });

  it('?event= — linked from a sheet or an NPC — opens that event', async () => {
    renderPage(PLAYER, '/campaigns/1/timeline?event=10');
    await screen.findByText('The Founding', { selector: 'p' });
    await waitFor(() => expect(settingsService.getEventNpcs).toHaveBeenCalledWith('1', 10));
    expect(settingsService.getEventNpcs).not.toHaveBeenCalledWith('1', 11);
  });
});

describe('TimelinePage — a long event holds its side (Robert, 2026-12-21)', () => {
  const DURING = { ...POINT_EVENT, id: 13, title: 'The Siege', year: 120, absolute_year: 120 };
  const LATER = { ...POINT_EVENT, id: 14, title: 'The Peace', year: 200, absolute_year: 200 };
  beforeEach(() => { settingsService.getCalendar.mockResolvedValue(CALENDAR); });

  it('draws its bar past the events inside it, down to a row saying when it ends', async () => {
    settingsService.getEvents.mockResolvedValue([SPAN_EVENT, DURING, LATER]);
    renderPage();
    await screen.findByText('The Siege');
    expect(screen.getAllByTestId('span-bar-11')).toHaveLength(3); // its own row, the siege, the end
    const end = screen.getByTestId('span-end-11');
    expect(end).toHaveTextContent('The Long War ends · 150 AK');
    expect(screen.getAllByTestId('dot-filled')).toHaveLength(2); // its start and its end
    expect(within(end).getByTestId('dot-filled')).toBeInTheDocument();
    expect(screen.getAllByTestId('dot-hollow')).toHaveLength(2); // the siege and the peace
    expect(screen.getAllByText(/150 AK/)).toHaveLength(1); // not on the card as well
    const follows = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(screen.getByText('The Siege').compareDocumentPosition(end) & follows).toBeTruthy();
    expect(end.compareDocumentPosition(screen.getByText('The Peace')) & follows).toBeTruthy();
  });

  it('draws the same bar and end row when nothing happens during it', async () => {
    settingsService.getEvents.mockResolvedValue([SPAN_EVENT, LATER]);
    renderPage();
    await screen.findByText('The Peace');
    expect(screen.getAllByTestId('span-bar-11')).toHaveLength(2); // its own row and the end
    expect(screen.getByTestId('span-end-11')).toHaveTextContent('The Long War ends · 150 AK');
  });
});

describe('TimelinePage — a long event ending on the date of something else (Robert, 2026-12-27)', () => {
  const SLUMBER = { ...POINT_EVENT, id: 15, title: 'Old Gods Slumber', year: 150, absolute_year: 150,
    era_dates: [{ ...POINT_EVENT.era_dates[0], year: 150 }] };
  beforeEach(() => { settingsService.getCalendar.mockResolvedValue(CALENDAR); });

  it('says the date once, with the end and the event side by side under it', async () => {
    settingsService.getEvents.mockResolvedValue([SPAN_EVENT, SLUMBER]);
    renderPage();
    await screen.findByText('Old Gods Slumber');
    expect(screen.getByTestId('shared-date')).toHaveTextContent('150 AK');
    expect(screen.getAllByText(/150 AK/)).toHaveLength(1);
    const box = screen.getByTestId('same-date-events');
    expect(within(box).getByText('Old Gods Slumber')).toBeInTheDocument();
    expect(within(box).getByTestId('span-end-11')).toHaveTextContent(/^The Long War ends/);
    expect(within(box).getByTestId('span-bar-11')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Move / })).toBeNull(); // nothing to put in order
  });

  it('two that end together share a pill with the date they end on', async () => {
    settingsService.getEvents.mockResolvedValue([SPAN_EVENT, { ...SPAN_EVENT, id: 16, title: 'The Siege', year: 120, absolute_year: 120 }]);
    renderPage();
    expect(await screen.findByTestId('shared-date')).toHaveTextContent('150 AK');
    const box = screen.getByTestId('same-date-events');
    expect(within(box).getByTestId('span-end-11')).toBeInTheDocument();
    expect(within(box).getByTestId('span-end-16')).toBeInTheDocument();
  });
});

describe('TimelinePage — on a phone every card is on one side of the line (responsive T9)', () => {
  const DURING = { ...POINT_EVENT, id: 13, title: 'The Siege', year: 120, absolute_year: 120 };
  const LATER = { ...POINT_EVENT, id: 14, title: 'The Peace', year: 200, absolute_year: 200 };
  const original = window.matchMedia;
  beforeEach(() => { settingsService.getCalendar.mockResolvedValue(CALENDAR); });
  afterEach(() => { window.matchMedia = original; });
  // A card left of the line is right-aligned (its text faces the line)
  const sideOf = (title) => (screen.getAllByText(title)[0].closest('.p-3').classList.contains('text-right') ? 'left' : 'right');

  it('alternates on a wider screen', async () => {
    window.matchMedia = vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    settingsService.getEvents.mockResolvedValue([SPAN_EVENT, DURING, LATER]);
    renderPage();
    await screen.findByText('The Peace');
    expect(['The Long War', 'The Siege', 'The Peace'].map(sideOf)).toEqual(['left', 'right', 'left']);
  });

  it('puts every card right of the line below sm, the long event still running its bar', async () => {
    window.matchMedia = vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    settingsService.getEvents.mockResolvedValue([SPAN_EVENT, DURING, LATER]);
    renderPage();
    await screen.findByText('The Peace');
    expect(window.matchMedia).toHaveBeenCalledWith('(min-width: 640px)');
    expect(['The Long War', 'The Siege', 'The Peace'].map(sideOf)).toEqual(['right', 'right', 'right']);
    expect(screen.getAllByTestId('span-bar-11')).toHaveLength(3);
  });
});

describe('TimelinePage — a beginning or an end not shared (Robert, 2026-12-21)', () => {
  beforeEach(() => { settingsService.getCalendar.mockResolvedValue(CALENDAR); });

  it('the GM sees the end marked, and player view leaves it out', async () => {
    settingsService.getEvents.mockResolvedValue([{ ...SPAN_EVENT, shared_sections: ['description', 'start'] }]);
    renderPage();
    const end = await screen.findByTestId('span-end-11');
    expect(end).toHaveTextContent('End not shared');
    expect(screen.queryByText('Beginning not shared')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /player view/i }));
    await waitFor(() => expect(screen.queryByTestId('span-end-11')).toBeNull());
    expect(screen.getByText('The Long War')).toBeInTheDocument();
    expect(screen.queryByText(/150 AK/)).toBeNull();
    expect(screen.queryByText('Span')).toBeNull();
  });

  it('an event known only by its end stands at its end', async () => {
    settingsService.getEvents.mockResolvedValue([
      { ...SPAN_EVENT, era_id: null, year: null, absolute_year: null, era_dates: [], gm_notes: null, is_shared: null }]);
    renderPage({ id: 1, name: 'Test', userRole: 'player' });
    await screen.findByText('The Long War');
    expect(screen.getByText('Ended')).toBeInTheDocument();
    expect(screen.getByText('150 AK')).toBeInTheDocument();
    expect(screen.queryByText('Unknown Date')).toBeNull();
  });

  it('closing the sharing dialog takes the markers from the server', async () => {
    revealService.getGrants.mockResolvedValue({ sections: [], grants: [] });
    revealService.getGrantees.mockResolvedValue({ campaigns: [], players: [] });
    settingsService.getEvents.mockResolvedValueOnce([{ ...SPAN_EVENT, shared_sections: ['start', 'end'] }]);
    settingsService.getEvents.mockResolvedValue([{ ...SPAN_EVENT, shared_sections: ['start'] }]);
    renderPage();
    await screen.findByTestId('span-end-11');
    expect(screen.queryByText('End not shared')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Visibility: The Long War' }));
    await screen.findByTestId('reveal-control');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(await screen.findByText('End not shared')).toBeInTheDocument();
  });
});

describe('TimelinePage — several events of one date (Robert, 2026-12-21)', () => {
  const at20 = (id, title, extra) => ({ ...POINT_EVENT, id, title, year: 20, absolute_year: 20,
    era_dates: [{ ...POINT_EVENT.era_dates[0], year: 20 }], ...extra });
  const WAR = at20(21, 'Second War', { end_era_id: 1, end_year: 421, end_absolute_year: 421 });
  const GODS = at20(22, 'Gods Consumed');
  const BEACON = at20(23, 'The Beacon');
  beforeEach(() => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([WAR, GODS, BEACON]);
  });
  const boxTitles = () => within(screen.getByTestId('same-date-events'))
    .getAllByText(/^(Gods Consumed|The Beacon)$/).map(el => el.textContent);

  it('says the date once, on their shared dot', async () => {
    renderPage();
    await screen.findByText('Gods Consumed');
    expect(screen.getByTestId('shared-date')).toHaveTextContent('20 AK');
    expect(screen.getAllByText(/(^|\D)20 AK/)).toHaveLength(1);
    expect(boxTitles()).toEqual(['Gods Consumed', 'The Beacon']);
    expect(within(screen.getByTestId('same-date-events')).queryByText('Second War')).toBeNull(); // long: below, with its bar
    expect(screen.getByTestId('span-end-21')).toHaveTextContent('Second War ends · 421 AK');
  });

  it('the GM moves one with the arrows; the order is saved for the whole date', async () => {
    settingsService.reorderEvents.mockResolvedValue([]);
    renderPage();
    await screen.findByText('Gods Consumed');
    expect(screen.getByRole('button', { name: 'Move Gods Consumed earlier' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Move Second War/ })).toBeNull(); // alone among the long ones
    fireEvent.click(screen.getByRole('button', { name: 'Move Gods Consumed later' }));
    expect(boxTitles()).toEqual(['The Beacon', 'Gods Consumed']);
    await waitFor(() => expect(settingsService.reorderEvents).toHaveBeenCalledWith('1', [23, 22, 21]));
  });

  it('a refused order is put back, with the reason', async () => {
    settingsService.reorderEvents.mockRejectedValue({ response: { data: { detail: 'The events of this date have changed' } } });
    renderPage();
    await screen.findByText('Gods Consumed');
    fireEvent.click(screen.getByRole('button', { name: 'Move Gods Consumed later' }));
    expect(await screen.findByText(/events of this date have changed/)).toBeInTheDocument();
    expect(boxTitles()).toEqual(['Gods Consumed', 'The Beacon']);
  });

  it('a player gets no arrows', async () => {
    renderPage({ id: 1, name: 'Test', userRole: 'player' });
    await screen.findByText('Gods Consumed');
    expect(screen.queryByRole('button', { name: /^Move / })).toBeNull();
  });
});

describe('TimelinePage — Month in the event form (Robert, 2026-12-21)', () => {
  const openEdit = async (event, calendar = CALENDAR_WITH_MONTHS) => {
    settingsService.getCalendar.mockResolvedValue(calendar);
    settingsService.getEvents.mockResolvedValue([event]);
    settingsService.updateEvent.mockResolvedValue({});
    renderPage();
    await screen.findByText('The Founding', { selector: 'p' });
    const editButtons = screen.getAllByText('Edit');
    fireEvent.click(editButtons[editButtons.length - 1]);
    await screen.findByText('Edit Timeline Event');
  };

  it('a day waits for a month', async () => {
    await openEdit(POINT_EVENT);
    expect(screen.getByLabelText('Day')).toBeDisabled();
    expect(screen.getByLabelText('End Day')).toBeDisabled();
    expect(screen.getByLabelText('Month')).toBeEnabled();
  });

  it('shows and keeps the month and day an event has', async () => {
    await openEdit({ ...POINT_EVENT, month_order: 1, day: 5 });
    expect(screen.getByLabelText('Month')).toHaveTextContent('Frostfall');
    expect(screen.getByLabelText('Day')).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(settingsService.updateEvent).toHaveBeenCalledWith(
      '1', 10, expect.objectContaining({ month_order: 1, day: 5 })));
  });

  it('says so when the calendar has no months', async () => {
    await openEdit(POINT_EVENT, CALENDAR);
    expect(screen.getByLabelText('Month')).toBeDisabled();
    expect(screen.getByLabelText('Month')).toHaveTextContent('No months in the calendar');
  });
});

describe('TimelinePage — era break (Robert, 2026-12-21)', () => {
  const BEFORE = { ...ERA, id: 2, name: 'The Dark', abbreviation: 'BK', direction: 'descending', is_primary: false,
    is_current: false, era_end_absolute: 0 };
  const events = [
    { ...POINT_EVENT, id: 15, title: 'Last Night', era_id: 2, absolute_year: 0 }, POINT_EVENT,
  ];
  const calendarWith = (before) => ({ ...CALENDAR, eras: [{ ...ERA, era_start_absolute: 1 }, before] });

  it('marks the crossing between the two events, naming the era that ends and the one that begins', async () => {
    settingsService.getCalendar.mockResolvedValue(calendarWith(BEFORE));
    settingsService.getEvents.mockResolvedValue(events);
    renderPage();
    const mark = await screen.findByTestId('era-break');
    expect(mark).toHaveTextContent('End of The Dark');
    expect(mark).toHaveTextContent('Age of Kings (AK)');
    const follows = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(screen.getByText('Last Night').compareDocumentPosition(mark) & follows).toBeTruthy();
    expect(mark.compareDocumentPosition(screen.getByText('The Founding', { selector: 'p' })) & follows).toBeTruthy();
  });

  it('player view never names an era that is not shared', async () => {
    settingsService.getCalendar.mockResolvedValue(calendarWith({ ...BEFORE, is_shared: false }));
    settingsService.getEvents.mockResolvedValue(events);
    renderPage();
    await screen.findByTestId('era-break');
    fireEvent.click(screen.getByRole('button', { name: /player view/i }));
    await waitFor(() => expect(screen.getByTestId('era-break')).not.toHaveTextContent('The Dark'));
    expect(screen.getByTestId('era-break')).toHaveTextContent('Age of Kings');
  });
});

describe('TimelinePage — the whole description is on the card (Robert, 2026-12-21)', () => {
  const text = 'The Heart of Yaara is made.\n\nLey is created.\n  - Alatan falls.';
  const exact = (_, el) => el.tagName === 'P' && el.textContent === text;

  it.each([['dated', POINT_EVENT], ['unknown date', HIDDEN_EVENT]])(
    'keeps its line breaks, uncut, and is not repeated when the card is open (%s)', async (_, base) => {
      settingsService.getCalendar.mockResolvedValue(CALENDAR);
      settingsService.getEvents.mockResolvedValue([{ ...base, description: text }]);
      renderPage(undefined, `/campaigns/1/timeline?event=${base.id}`);
      await screen.findByPlaceholderText('Private notes…'); // the card is open and loaded
      const shown = screen.getAllByText(exact);
      expect(shown).toHaveLength(1);
      expect(shown[0]).toHaveClass('whitespace-pre-wrap');
      expect(shown[0].className).not.toMatch(/line-clamp/);
    });
});

describe('TimelinePage — how an event ended (Robert, 2026-12-21)', () => {
  const ENDED = { ...SPAN_EVENT, end_description: 'The old gods flee.\nBelthil is the only god.' };
  beforeEach(() => { settingsService.getCalendar.mockResolvedValue(CALENDAR); });
  const openEdit = async (title) => {
    await screen.findByText(title, { selector: 'p' });
    const editButtons = screen.getAllByText('Edit');
    fireEvent.click(editButtons[editButtons.length - 1]);
    await screen.findByText('Edit Timeline Event');
  };

  it('shows the end description once, in the end row, even with the card open', async () => {
    settingsService.getEvents.mockResolvedValue([ENDED]);
    renderPage(undefined, '/campaigns/1/timeline?event=11');
    await screen.findByDisplayValue('Secret war notes.');
    expect(screen.getByTestId('span-end-11')).toHaveTextContent('Belthil is the only god.');
    expect(screen.getAllByText(/Belthil is the only god/)).toHaveLength(1);
  });

  it('an event with no end row shows it on the open card', async () => {
    settingsService.getEvents.mockResolvedValue([{ ...HIDDEN_EVENT, end_description: 'It faded.' }]);
    renderPage(undefined, '/campaigns/1/timeline?event=12');
    expect(await screen.findByText('It faded.')).toBeInTheDocument();
  });

  it('is edited in the form, and saved', async () => {
    settingsService.getEvents.mockResolvedValue([ENDED]);
    settingsService.updateEvent.mockResolvedValue({});
    renderPage();
    await openEdit('The Long War');
    const box = screen.getByLabelText(/End description/);
    expect(box).toHaveValue(ENDED.end_description);
    fireEvent.change(box, { target: { value: 'Peace.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(settingsService.updateEvent).toHaveBeenCalledWith(
      '1', 11, expect.objectContaining({ end_description: 'Peace.' })));
  });

  it('the form offers it only once the event has an end', async () => {
    settingsService.getEvents.mockResolvedValue([POINT_EVENT]);
    renderPage();
    await openEdit('The Founding');
    expect(screen.queryByLabelText(/End description/)).toBeNull();
    const boxes = screen.getAllByRole('textbox').filter(b => b.getAttribute('inputmode') === 'numeric');
    fireEvent.change(boxes[2], { target: { value: '9' } }); // start year, start day, END YEAR, end day
    expect(screen.getByLabelText(/End description/)).toBeInTheDocument();
  });
});

describe('TimelinePage — GM notes in the event form (Robert, 2026-12-21)', () => {
  beforeEach(() => { settingsService.getCalendar.mockResolvedValue(CALENDAR); });

  it('a new event is created with its private notes', async () => {
    settingsService.getEvents.mockResolvedValue([]);
    settingsService.createEvent.mockResolvedValue({ ...POINT_EVENT, id: 99 });
    renderPage();
    fireEvent.click(await screen.findByText('New Event'));
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Omen' } });
    fireEvent.change(screen.getByLabelText(/GM Notes/), { target: { value: ' It was a trick. ' } });
    fireEvent.click(screen.getByText('Create'));
    await waitFor(() => expect(settingsService.createEvent).toHaveBeenCalledWith(
      '1', expect.objectContaining({ title: 'Omen', gm_notes: 'It was a trick.' }),
    ));
  });

  it('notes saved on the open card are what the edit dialog shows and saves, never the old ones', async () => {
    settingsService.getEvents.mockResolvedValue([SPAN_EVENT]);
    settingsService.updateEvent.mockResolvedValue({});
    renderPage(undefined, '/campaigns/1/timeline?event=11');
    fireEvent.change(await screen.findByDisplayValue('Secret war notes.'), { target: { value: 'New notes' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull());

    const editButtons = screen.getAllByText('Edit');
    fireEvent.click(editButtons[editButtons.length - 1]);
    await screen.findByText('Edit Timeline Event');
    expect(screen.getByLabelText(/GM Notes/)).toHaveValue('New notes');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(settingsService.updateEvent).toHaveBeenLastCalledWith(
      '1', 11, expect.objectContaining({ title: 'The Long War', gm_notes: 'New notes' }),
    ));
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

describe('TimelinePage — linking to an event when nothing is left to link (Robert, 2026-12-27)', () => {
  const open = () => renderPage(undefined, '/campaigns/1/timeline?event=10');
  beforeEach(() => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([POINT_EVENT]);
    settingsService.getEventNpcs.mockResolvedValue([{ id: 1, npc_id: 3, npc_name: 'Belthil' }]);
  });

  it('says so, with a link to create one, instead of dropping the picker', async () => {
    npcService.getNpcs.mockResolvedValue([{ id: 3, name: 'Belthil' }]);
    open();
    const hint = await screen.findByText(/There are no other NPCs in this world to link/);
    expect(within(hint).getByRole('link', { name: 'Create one' })).toHaveAttribute('href', '/campaigns/1/npcs');
    expect(screen.getByText(/There are no locations in this world to link/)).toBeInTheDocument();
    expect(await screen.findByText(/There are no organizations in this world to link/)).toBeInTheDocument();
  });

  it('a second NPC can be linked once one is', async () => {
    npcService.getNpcs.mockResolvedValue([{ id: 3, name: 'Belthil' }, { id: 4, name: 'Barazughn' }]);
    open();
    expect(await screen.findByLabelText('NPC to add')).toBeInTheDocument();
    expect(screen.queryByText(/NPCs in this world to link/)).toBeNull();
  });

  it('a list that failed to load is not called empty', async () => {
    npcService.getNpcs.mockRejectedValue(new Error('down'));
    open();
    expect(await screen.findByText(/Could not load the NPCs to link/)).toBeInTheDocument();
    expect(screen.queryByText(/There are no other NPCs/)).toBeNull();
  });

  it('a player sees none of it', async () => {
    renderPage({ id: 1, name: 'Test', userRole: 'player' }, '/campaigns/1/timeline?event=10');
    expect(await screen.findByText('Belthil')).toBeInTheDocument();
    expect(screen.queryByText(/in this world to link/)).toBeNull();
  });
});

describe('TimelinePage — event history (player legends T4 QA)', () => {
  it('the GM opens any event\'s history, with Restore', async () => {
    settingsService.getCalendar.mockResolvedValue(CALENDAR);
    settingsService.getEvents.mockResolvedValue([POINT_EVENT]);
    renderPage();
    await screen.findByText('The Founding', { selector: 'p' });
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
    await screen.findByText('The Founding', { selector: 'p' });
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
    await screen.findByText('The Founding', { selector: 'p' });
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
    await screen.findByText('The Founding', { selector: 'p' });
    fireEvent.click(within(document.getElementById('timeline-event-10')).getByText('Edit'));
    await screen.findByText('Edit Timeline Event');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(settingsService.updateEvent).toHaveBeenCalled());
    expect(settingsService.updateEvent.mock.calls[0][2].date_qualifier).toBe('before');
  });
});
