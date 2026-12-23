import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import SearchSelect, { eventDateHint } from './SearchSelect';

const OPTIONS = [
  { value: '1', label: 'Alata Founded', hint: '1 ABF' },
  { value: '2', label: 'Citadel Construction', hint: '5 ABF' },
  { value: '3', label: 'Belthil is born', hint: '20 ABF' },
];

function Harness({ onChange = () => {}, ...props }) {
  const [value, setValue] = useState('');
  return (
    <SearchSelect value={value} onValueChange={v => { setValue(v); onChange(v); }} options={OPTIONS}
      placeholder="Choose an event…" aria-label="Event" {...props} />
  );
}

const openPicker = () => fireEvent.click(screen.getByRole('combobox', { name: 'Event' }));

describe('SearchSelect', () => {
  it('drops its list into the flow inside a dialog, which scrolls inside itself (responsive T6)', () => {
    render(<Harness />);
    openPicker();
    const panel = screen.getByRole('listbox').parentElement;
    expect(panel).toHaveClass('absolute', 'in-[[role=dialog]]:static');
  });

  it('shows the placeholder and no list until opened', () => {
    render(<Harness />);
    expect(screen.getByText('Choose an event…')).toBeInTheDocument();
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('lists every option with its hint when opened', () => {
    render(<Harness />);
    openPicker();
    expect(screen.getAllByRole('option')).toHaveLength(3);
    expect(screen.getByText('20 ABF')).toBeInTheDocument();
  });

  it('narrows the list by name as you type', () => {
    render(<Harness />);
    openPicker();
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'cit' } });
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['Citadel Construction5 ABF']);
  });

  it('also matches the hint, so an event can be found by its date', () => {
    render(<Harness />);
    openPicker();
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: '20 abf' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option', { name: /Belthil is born/ })).toBeInTheDocument();
  });

  it('says so when nothing matches', () => {
    render(<Harness />);
    openPicker();
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'zzz' } });
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByText('Nothing matches')).toBeInTheDocument();
  });

  it('picks on click, closes, and shows the choice on the trigger', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    openPicker();
    fireEvent.click(screen.getByRole('option', { name: /Citadel Construction/ }));
    expect(onChange).toHaveBeenCalledWith('2');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Event' })).toHaveTextContent('Citadel Construction');
  });

  it('picks with the arrow keys and Enter', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    openPicker();
    const search = screen.getByLabelText('Search');
    fireEvent.keyDown(search, { key: 'ArrowDown' });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('2');
  });

  it('closes on Escape without choosing', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    openPicker();
    fireEvent.keyDown(screen.getByLabelText('Search'), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('closes when clicking elsewhere', () => {
    render(<div><Harness /><p>outside</p></div>);
    openPicker();
    fireEvent.mouseDown(screen.getByText('outside'));
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('offers a None entry at the top when given one', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} noneOption={{ value: '__none__', label: 'None' }} />);
    openPicker();
    expect(screen.getAllByRole('option')[0]).toHaveTextContent('None');
    fireEvent.click(screen.getAllByRole('option')[0]);
    expect(onChange).toHaveBeenCalledWith('__none__');
  });

  it('counts the choices on a long list', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ value: String(i), label: `Event ${i}` }));
    render(<SearchSelect value="" onValueChange={() => {}} options={many} aria-label="Event" />);
    openPicker();
    expect(screen.getByText(/12 to choose from/)).toBeInTheDocument();
  });
});

describe('eventDateHint', () => {
  it('is the first era date, or nothing for an undated event', () => {
    expect(eventDateHint({ era_dates: [{ year: 1200, abbreviation: 'AR' }] })).toBe('1,200 AR');
    expect(eventDateHint({ era_dates: [] })).toBeUndefined();
    expect(eventDateHint({})).toBeUndefined();
  });
});
