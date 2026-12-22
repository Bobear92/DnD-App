import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/settings/settingsService', () => ({ default: { getEvents: vi.fn(), addEventLocation: vi.fn() } }));
// A native <select> stands in for the Radix one (its portal does not open in jsdom).
vi.mock('@/components/ui/select', () => ({
  Select: ({ value, onValueChange, children }) => (
    <select data-testid="pick" value={value} onChange={e => onValueChange(e.target.value)}><option value="">—</option>{children}</select>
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
    <select data-testid="pick" value={value} onChange={e => onValueChange(e.target.value)}>
      <option value="">—</option>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  ),
}));

import settingsService from '@/settings/settingsService';
import LinkEventForm from './LinkEventForm';

const onLinked = vi.fn();
const show = () => render(<LinkEventForm scope="3" locationId="7" linkedIds={[1]} onLinked={onLinked} />);

beforeEach(() => {
  vi.clearAllMocks();
  settingsService.getEvents.mockResolvedValue([{ id: 1, title: 'Linked' }, { id: 2, title: 'The Siege' }]);
});

describe('LinkEventForm', () => {
  it('offers only events not linked yet, links one and tells the page', async () => {
    settingsService.addEventLocation.mockResolvedValue({});
    show();
    const pick = await screen.findByTestId('pick');
    expect([...pick.options].map(o => o.textContent)).toEqual(['—', 'The Siege']);
    fireEvent.change(pick, { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Event note'), { target: { value: ' Fought here ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Link event' }));
    await waitFor(() => expect(onLinked).toHaveBeenCalled());
    expect(settingsService.addEventLocation).toHaveBeenCalledWith('3', 2, { location_id: 7, description: 'Fought here' });
  });

  it('says why when it fails', async () => {
    settingsService.addEventLocation.mockRejectedValue({ response: { data: { detail: 'Already linked' } } });
    show();
    fireEvent.change(await screen.findByTestId('pick'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Link event' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Already linked');
    expect(onLinked).not.toHaveBeenCalled();
  });
});
