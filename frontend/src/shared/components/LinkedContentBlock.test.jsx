import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/shared/anchorService', () => ({
  default: { list: vi.fn(), create: vi.fn(), linkExisting: vi.fn(), unlink: vi.fn() },
}));
vi.mock('@/locations/locationService', () => ({ default: { getLocations: vi.fn() } }));
vi.mock('@/npcs/npcService', () => ({ default: { getNpcs: vi.fn() } }));
vi.mock('@/settings/settingsService', () => ({ default: { getEvents: vi.fn(), getCalendar: vi.fn() } }));
vi.mock('@/shared/contentScope', () => ({ useContentScope: vi.fn() }));
// A native <select> stands in for the Radix one (its portal does not open in jsdom).
vi.mock('@/components/ui/select', () => ({
  Select: ({ value, onValueChange, children }) => (
    <select data-testid="native-select" value={value} onChange={e => onValueChange(e.target.value)}>
      <option value="">—</option>{children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }) => <>{children}</>,
  SelectItem: ({ value, children }) => <option value={value}>{children}</option>,
}));
// The search picker likewise: a native <select> of its options (SearchSelect.test.jsx covers the real one).
vi.mock('@/shared/components/SearchSelect', async (importOriginal) => ({
  ...(await importOriginal()),
  default: ({ value, onValueChange, options }) => (
    <select data-testid="native-select" value={value} onChange={e => onValueChange(e.target.value)}>
      <option value="">—</option>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  ),
}));

import anchorService from '@/shared/anchorService';
import locationService from '@/locations/locationService';
import npcService from '@/npcs/npcService';
import settingsService from '@/settings/settingsService';
import { useContentScope } from '@/shared/contentScope';
import LinkedContentBlock, { LINKED_TYPES } from './LinkedContentBlock';

const LINK = { id: 1, content_type: 'location', content_id: 10, name: 'Millhaven', description: 'Born here',
  can_edit: true, can_unlink: true };
const VISIBLE = [{ id: 10, name: 'Millhaven' }, { id: 11, name: 'Mill Creek' }, { id: 12, name: 'Stormkeep' }];

function renderBlock(props = {}) {
  return render(
    <MemoryRouter>
      <LinkedContentBlock anchorType="character" anchorId={4} contentType="location" canManage {...props} />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useContentScope.mockReturnValue({ scope: 42, basePath: '/campaigns/42' });
  anchorService.list.mockResolvedValue([LINK]);
  locationService.getLocations.mockResolvedValue(VISIBLE);
});

describe('LinkedContentBlock', () => {
  it('every type in the config can be created and found by name', () => {
    for (const config of Object.values(LINKED_TYPES)) {
      expect(config.quickFields.length).toBeGreaterThan(0);
      expect(typeof config.loadCandidates).toBe('function');
      expect(config.pagePath('/b', 3)).toMatch(/^\/b\//);
    }
  });

  it('lists the linked pieces with a link to their page and how they are linked', async () => {
    renderBlock();
    const link = await screen.findByRole('link', { name: 'Millhaven' });
    expect(link).toHaveAttribute('href', '/campaigns/42/locations/10');
    expect(screen.getByText('Born here')).toBeInTheDocument();
    expect(screen.getByText('Editable')).toBeInTheDocument();
    expect(anchorService.list).toHaveBeenCalledWith('character', 4, 'location');
  });

  it('hides every control when the reader cannot manage the starting point', async () => {
    anchorService.list.mockResolvedValue([{ ...LINK, can_unlink: false, can_edit: false }]);
    renderBlock({ canManage: false });
    await screen.findByText('Millhaven');
    expect(screen.queryByTestId('create-location')).toBeNull();
    expect(screen.queryByTestId('link-existing-location')).toBeNull();
    expect(screen.queryByTestId('unlink-location-1')).toBeNull();
    expect(screen.queryByText('Editable')).toBeNull();
  });

  it('a quick create sends only the name and how it is linked, then lists it', async () => {
    anchorService.list.mockResolvedValue([]);
    anchorService.create.mockResolvedValue({ ...LINK, id: 2, content_id: 20, name: 'Ashford', description: 'Home' });
    renderBlock();
    await screen.findByText('No locations linked.');
    fireEvent.click(screen.getByTestId('create-location'));
    fireEvent.change(screen.getByLabelText('Name *'), { target: { value: '  Ashford ' } });
    fireEvent.change(screen.getByLabelText('How it is linked (optional)'), { target: { value: 'Home' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create location' }));
    expect(await screen.findByRole('link', { name: 'Ashford' })).toBeInTheDocument();
    expect(anchorService.create).toHaveBeenCalledWith('character', 4, 'location', { name: 'Ashford' }, 'Home');
  });

  it('tells the page its list once loaded and after a change, with the page\'s own example text', async () => {
    const onLinksChange = vi.fn();
    anchorService.unlink.mockResolvedValue();
    renderBlock({ anchorType: 'organization', onLinksChange, linkPlaceholder: 'e.g. Headquarters' });
    expect(onLinksChange).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByTestId('link-existing-location'));
    expect(screen.getByPlaceholderText('e.g. Headquarters')).toBeInTheDocument();
    await waitFor(() => expect(onLinksChange).toHaveBeenLastCalledWith([LINK]));
    fireEvent.click(await screen.findByTestId('unlink-location-1'));
    await waitFor(() => expect(onLinksChange).toHaveBeenLastCalledWith([]));
    expect(onLinksChange).toHaveBeenCalledTimes(2);
  });

  it('asks "Do you mean …?" with what the reader can see, and links that one instead', async () => {
    anchorService.linkExisting.mockResolvedValue({ ...LINK, id: 3, content_id: 11, name: 'Mill Creek',
      description: null, can_edit: false });
    renderBlock();
    await screen.findByText('Millhaven');
    fireEvent.click(screen.getByTestId('create-location'));
    fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'mill' } });
    const offer = await screen.findByTestId('did-you-mean');
    // Millhaven is already linked: named as such, with nothing to click; Mill Creek is offered.
    expect(offer).toHaveTextContent('Mill Creek');
    expect(screen.getByTestId('already-linked-10')).toHaveTextContent('Millhaven');
    expect(screen.getAllByRole('button', { name: 'Link this one' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Link this one' }));
    expect(await screen.findByRole('link', { name: 'Mill Creek' })).toBeInTheDocument();
    expect(anchorService.linkExisting).toHaveBeenCalledWith('character', 4, 'location', 11, '');
    expect(anchorService.create).not.toHaveBeenCalled();
  });

  it('links an existing piece chosen from the ones not linked yet', async () => {
    anchorService.linkExisting.mockResolvedValue({ ...LINK, id: 4, content_id: 12, name: 'Stormkeep',
      description: 'Visited', can_edit: false });
    renderBlock();
    await screen.findByText('Millhaven');
    fireEvent.click(screen.getByTestId('link-existing-location'));
    const select = await screen.findByTestId('native-select');
    expect(screen.queryByRole('option', { name: 'Millhaven' })).toBeNull();
    fireEvent.change(select, { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('How it is linked (optional)'), { target: { value: 'Visited' } });
    fireEvent.click(screen.getByRole('button', { name: 'Link' }));
    expect(await screen.findByRole('link', { name: 'Stormkeep' })).toBeInTheDocument();
    expect(anchorService.linkExisting).toHaveBeenCalledWith('character', 4, 'location', 12, 'Visited');
  });

  it('a player\'s X on their untouched piece asks first, because it deletes it', async () => {
    anchorService.list.mockResolvedValue([{ ...LINK, unlink_deletes: true }]);
    anchorService.unlink.mockResolvedValue();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderBlock();
    const x = await screen.findByRole('button', { name: 'Delete Millhaven' });
    fireEvent.click(x);
    expect(anchorService.unlink).not.toHaveBeenCalled();
    fireEvent.click(x);
    await waitFor(() => expect(screen.queryByText('Millhaven')).toBeNull());
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(confirm.mock.calls[0][0]).toMatch(/deletes the location entirely/);
    confirm.mockRestore();
  });

  it('unlinks a piece without deleting it', async () => {
    anchorService.unlink.mockResolvedValue();
    renderBlock();
    fireEvent.click(await screen.findByTestId('unlink-location-1'));
    await waitFor(() => expect(screen.queryByText('Millhaven')).toBeNull());
    expect(anchorService.unlink).toHaveBeenCalledWith('character', 4, 'location', 1);
  });

  it('shows the server\'s refusal', async () => {
    anchorService.create.mockRejectedValue({ response: { data: { detail: 'You cannot edit this NPC' } } });
    renderBlock({ anchorType: 'npc' });
    await screen.findByText('Millhaven');
    fireEvent.click(screen.getByTestId('create-location'));
    fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Zed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create location' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You cannot edit this NPC');
  });
});

describe('LinkedContentBlock — timeline events (player legends T4)', () => {
  const EVENT_LINK = { id: 5, content_type: 'timeline_event', content_id: 30, name: 'Born', summary: '12 AR',
    description: 'My birth', can_edit: true, can_unlink: true };
  const renderEvents = (props = {}) => renderBlock({ contentType: 'timeline_event', ...props });

  beforeEach(() => {
    anchorService.list.mockResolvedValue([EVENT_LINK]);
    settingsService.getEvents.mockResolvedValue([{ id: 31, title: 'The Flood' }]);
    settingsService.getCalendar.mockResolvedValue({ eras: [{ id: 7, name: 'Age of Reckoning', abbreviation: 'AR' }] });
  });

  it('lists each event with its date and links to it on the timeline', async () => {
    renderEvents();
    const link = await screen.findByRole('link', { name: 'Born' });
    expect(link).toHaveAttribute('href', '/campaigns/42/timeline?event=30');
    expect(screen.getByText('12 AR')).toBeInTheDocument();
    expect(screen.getByText('My birth')).toBeInTheDocument();
  });

  it('a quick create asks for the title, an era the reader sees and the year — sent as numbers', async () => {
    anchorService.list.mockResolvedValue([]);
    anchorService.create.mockResolvedValue(EVENT_LINK);
    renderEvents();
    await screen.findByText('No timeline events linked.');
    await waitFor(() => expect(screen.getByTestId('create-timeline_event')).not.toBeDisabled());
    fireEvent.click(screen.getByTestId('create-timeline_event'));
    fireEvent.change(screen.getByLabelText('Title *'), { target: { value: ' Born ' } });
    const create = screen.getByRole('button', { name: 'Create event' });
    expect(create).toBeDisabled(); // no era or year yet
    fireEvent.change(screen.getByTestId('native-select'), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText('Year *'), { target: { value: '1,012' } });
    fireEvent.change(screen.getByLabelText('How it is linked (optional)'), { target: { value: 'My birth' } });
    fireEvent.click(create);
    await waitFor(() => expect(anchorService.create).toHaveBeenCalledWith(
      'character', 4, 'timeline_event', { title: 'Born', era_id: 7, year: 1012 }, 'My birth'));
    expect(await screen.findByText('12 AR')).toBeInTheDocument();
  });

  it('with no era shared there is a note instead of Create new — linking still works', async () => {
    settingsService.getCalendar.mockResolvedValue({ eras: [] });
    renderEvents();
    expect(await screen.findByTestId('create-blocked-timeline_event')).toHaveTextContent(/No era .* is shared with you/);
    expect(screen.queryByTestId('create-timeline_event')).toBeNull();
    expect(screen.getByTestId('link-existing-timeline_event')).toBeInTheDocument();
  });

  it('a world with no calendar is the same note', async () => {
    settingsService.getCalendar.mockRejectedValue({ response: { status: 404 } });
    renderEvents();
    expect(await screen.findByTestId('create-blocked-timeline_event')).toBeInTheDocument();
  });

  it('tells the GM where to add an era', async () => {
    useContentScope.mockReturnValue({ scope: 42, basePath: '/campaigns/42', isGm: true });
    settingsService.getCalendar.mockResolvedValue({ eras: [] });
    renderEvents();
    expect(await screen.findByTestId('create-blocked-timeline_event')).toHaveTextContent(/Timeline page/);
  });

  it('a reader who cannot manage loads no calendar and sees no note', async () => {
    renderEvents({ canManage: false });
    await screen.findByText('Born');
    expect(settingsService.getCalendar).not.toHaveBeenCalled();
    expect(screen.queryByTestId('create-blocked-timeline_event')).toBeNull();
  });

  it('keeps the server\'s timeline order after linking one — never re-sorted by name', async () => {
    const LATER = { ...EVENT_LINK, id: 6, content_id: 32, name: 'Aardvark war', summary: '40 AR' };
    anchorService.list.mockResolvedValueOnce([EVENT_LINK]).mockResolvedValueOnce([EVENT_LINK, LATER]);
    anchorService.linkExisting.mockResolvedValue(LATER);
    settingsService.getEvents.mockResolvedValue([{ id: 32, title: 'Aardvark war' }]);
    renderEvents();
    await screen.findByRole('link', { name: 'Born' });
    fireEvent.click(screen.getByTestId('link-existing-timeline_event'));
    fireEvent.change(await screen.findByTestId('native-select'), { target: { value: '32' } });
    fireEvent.click(screen.getByRole('button', { name: 'Link' }));
    await screen.findByRole('link', { name: 'Aardvark war' });
    await waitFor(() => expect(anchorService.list).toHaveBeenCalledTimes(2));
    expect(screen.getAllByRole('link').map(l => l.textContent)).toEqual(['Born', 'Aardvark war']);
  });
});


describe('LinkedContentBlock — NPCs (player legends T5)', () => {
  const MENTOR = { id: 3, content_type: 'npc', content_id: 30, name: 'Old Mira', description: 'My old mentor',
    summary: 'Dwarf · Smith', can_edit: true, can_unlink: true };

  beforeEach(() => {
    anchorService.list.mockResolvedValue([MENTOR]);
    npcService.getNpcs.mockResolvedValue([{ id: 4, name: 'Legend' }, { id: 30, name: 'Old Mira' },
      { id: 31, name: 'Rival' }]);
  });

  it('lists each NPC with race · occupation and links to its page', async () => {
    render(<MemoryRouter><LinkedContentBlock anchorType="character" anchorId={4} contentType="npc" canManage /></MemoryRouter>);
    expect(await screen.findByRole('link', { name: 'Old Mira' })).toHaveAttribute('href', '/campaigns/42/npcs/30');
    expect(screen.getByText('Dwarf · Smith')).toBeInTheDocument();
    expect(screen.getByText('My old mentor')).toBeInTheDocument();
  });

  it('a quick create asks only for the name', async () => {
    anchorService.create.mockResolvedValue({ ...MENTOR, id: 5, content_id: 32, name: 'Gordan' });
    render(<MemoryRouter><LinkedContentBlock anchorType="character" anchorId={4} contentType="npc" canManage /></MemoryRouter>);
    fireEvent.click(await screen.findByTestId('create-npc'));
    fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Gordan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create NPC' }));
    await waitFor(() => expect(anchorService.create).toHaveBeenCalledWith(
      'character', 4, 'npc', { name: 'Gordan' }, ''));
  });

  it('"Do you mean …?" names an NPC that is already linked instead of showing nothing (QA, T5)', async () => {
    render(<MemoryRouter><LinkedContentBlock anchorType="character" anchorId={4} contentType="npc" canManage /></MemoryRouter>);
    await screen.findByRole('link', { name: 'Old Mira' });
    fireEvent.click(screen.getByTestId('create-npc'));
    fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Old Mir' } });
    const box = await screen.findByTestId('did-you-mean');
    expect(screen.getByTestId('already-linked-30')).toHaveTextContent('Already linked');
    expect(box).not.toHaveTextContent('Link this one');
  });

  it('a legend never offers itself as its own relationship', async () => {
    render(<MemoryRouter><LinkedContentBlock anchorType="npc" anchorId={4} contentType="npc" canManage /></MemoryRouter>);
    await screen.findByRole('link', { name: 'Old Mira' }); // the links are loaded before "already linked" is judged
    fireEvent.click(screen.getByTestId('link-existing-npc'));
    const select = await screen.findByTestId('native-select');
    await waitFor(() => expect(select.querySelectorAll('option')).toHaveLength(2)); // "—" + Rival
    expect(screen.getByRole('option', { name: 'Rival' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Legend' })).toBeNull();
    expect(screen.queryByRole('option', { name: 'Old Mira' })).toBeNull(); // already linked
  });
});

describe('LINKED_TYPES hints — the dimmed text beside each choice in Link existing', () => {
  it('an event shows its date, a location its type, an NPC its occupation', () => {
    expect(LINKED_TYPES.timeline_event.hint({ era_dates: [{ year: 20, abbreviation: 'ABF' }] })).toBe('20 ABF');
    expect(LINKED_TYPES.location.hint({ location_type: 'City' })).toBe('City');
    expect(LINKED_TYPES.npc.hint({ occupation: 'Smith' })).toBe('Smith');
    expect(LINKED_TYPES.npc.hint({})).toBeUndefined();
  });
});
