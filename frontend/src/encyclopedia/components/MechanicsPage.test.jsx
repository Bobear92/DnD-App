import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Ruler } from 'lucide-react';
import { MechanicsPage, Section, EditionToggle } from './MechanicsPage';

vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual('react-router-dom')),
  useParams: () => ({ campaignId: '7' }),
}));

function renderShell(props = {}) {
  return render(
    <MemoryRouter>
      <MechanicsPage backTestId="x-back" icon={Ruler} title="Spacing" subtitle="The 5-foot rule." {...props}>
        <Section title="A section">
          <p>Body text</p>
        </Section>
      </MechanicsPage>
    </MemoryRouter>
  );
}

describe('MechanicsPage shell', () => {
  it('renders the title, subtitle, back link and the sections', () => {
    renderShell();
    expect(screen.getByRole('heading', { level: 1, name: 'Spacing' })).toBeInTheDocument();
    expect(screen.getByText('The 5-foot rule.')).toBeInTheDocument();
    expect(screen.getByTestId('x-back')).toHaveAttribute('href', '/campaigns/7/encyclopedia');
    expect(screen.getByRole('heading', { level: 2, name: 'A section' })).toBeInTheDocument();
    expect(screen.getByText('Body text')).toBeInTheDocument();
  });

  it('keeps header and body in one readable-width column, with phone padding widened from sm', () => {
    renderShell();
    const header = screen.getByTestId('mechanics-page-header');
    const body = screen.getByTestId('mechanics-page-body');
    for (const el of [header, body]) expect(el).toHaveClass('max-w-3xl', 'mx-auto');
    expect(body).toHaveClass('px-4', 'sm:p-6');
    // actions stack under the title on a phone, sit beside it from sm
    expect(header).toHaveClass('flex-col', 'sm:flex-row');
  });

  it('renders actions only when given', () => {
    const { unmount } = renderShell();
    expect(screen.queryByRole('button')).toBeNull();
    unmount();
    renderShell({ actions: <button type="button">Act</button> });
    expect(screen.getByRole('button', { name: 'Act' })).toBeInTheDocument();
  });
});

describe('EditionToggle', () => {
  it('marks the current edition and reports a switch', () => {
    const onChange = vi.fn();
    render(<EditionToggle edition="5e" onChange={onChange} testIdPrefix="loading" />);
    expect(screen.getByTestId('loading-edition-5e')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('loading-edition-5.5e')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('loading-edition-5.5e')).toHaveTextContent('2024');
    fireEvent.click(screen.getByTestId('loading-edition-5.5e'));
    expect(onChange).toHaveBeenCalledWith('5.5e');
  });
});
