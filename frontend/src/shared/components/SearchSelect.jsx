import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Pick ONE existing thing out of a long list: a trigger like the shadcn Select, which opens a panel with a search box
 * on top and the matches below. Plain Select lists grew past the screen once a world had dozens of events (Robert,
 * 2026-12-21), so every "link an existing …" choice uses this instead. Short fixed lists (era, month, status) stay Select.
 *
 * Props (Select-shaped, so a swap is one line):
 *   value / onValueChange(value) — the chosen option's value, a string ('' = nothing chosen).
 *   options — [{ value, label, hint? }]; the hint (an event's date, an NPC's occupation) is shown dimmed and searched.
 *   noneOption — optional { value, label }: an entry at the top that clears the choice ("None").
 *   placeholder, id, className (the trigger), 'aria-label', 'data-testid' (the trigger), emptyText.
 */
export default function SearchSelect({
  value, onValueChange, options, noneOption, placeholder = 'Choose…', id, className,
  'aria-label': ariaLabel, 'data-testid': testId, emptyText = 'Nothing matches',
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef(null);
  const listRef = useRef(null);
  const listId = useId();

  const all = useMemo(() => (noneOption ? [noneOption, ...options] : options), [noneOption, options]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return options.filter(o => `${o.label} ${o.hint ?? ''}`.toLowerCase().includes(q));
  }, [all, options, query]);
  const selected = all.find(o => o.value === value && value !== '');

  // Clicking anywhere else closes it, like any dropdown.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);

  const toggle = () => {
    setQuery('');
    setActive(Math.max(0, all.findIndex(o => o.value === value)));
    setOpen(o => !o);
  };
  const pick = (option) => {
    onValueChange(option.value);
    setOpen(false);
  };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => Math.min(i + 1, shown.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (shown[active]) pick(shown[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
  };

  return (
    <div ref={rootRef} className="relative w-full min-w-0">
      <button type="button" id={id} role="combobox" aria-expanded={open} aria-controls={listId} aria-haspopup="listbox"
        aria-label={ariaLabel} data-testid={testId} onClick={toggle}
        className={cn(
          'flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm text-left focus:outline-none focus:ring-2 focus:ring-ring',
          className,
        )}>
        <span className={cn('truncate', !selected && 'text-muted-foreground')}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown className="h-4 w-4 opacity-50 shrink-0" />
      </button>

      {open && (
        // Inside a dialog the list is in the flow (`in-[[role=dialog]]:static`): DialogContent scrolls inside itself
        // (responsive T6), so an absolute list would be clipped at the dialog's bottom edge instead of growing it.
        <div className="absolute z-50 mt-1 w-full min-w-64 rounded-md border bg-popover text-popover-foreground shadow-md in-[[role=dialog]]:static">
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="h-4 w-4 text-muted-foreground shrink-0" />
            <input autoFocus value={query} placeholder="Search…" aria-label="Search"
              className="h-9 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              onChange={e => { setQuery(e.target.value); setActive(0); }} onKeyDown={onKeyDown} />
          </div>
          <ul ref={listRef} id={listId} role="listbox" className="max-h-64 overflow-y-auto p-1">
            {shown.length === 0 && <li className="px-2 py-2 text-sm text-muted-foreground">{emptyText}</li>}
            {shown.map((o, i) => (
              <li key={o.value} role="option" aria-selected={o.value === value} data-index={i}
                onMouseEnter={() => setActive(i)} onMouseDown={e => e.preventDefault()} onClick={() => pick(o)}
                className={cn('flex items-center gap-2 rounded-sm px-2 py-1.5 text-sm cursor-pointer',
                  i === active && 'bg-accent text-accent-foreground')}>
                <Check className={cn('h-3.5 w-3.5 shrink-0', o.value === value ? 'opacity-100' : 'opacity-0')} />
                {/* The hint goes UNDER the name: beside it, a long occupation squeezed the name to "A…" in a narrow
                    panel (Robert, 2026-12-21). The name always gets the full width. */}
                <span className="flex-1 min-w-0">
                  <span className="block truncate">{o.label}</span>
                  {o.hint && <span className="block truncate text-xs text-muted-foreground">{o.hint}</span>}
                </span>
              </li>
            ))}
          </ul>
          {query === '' && options.length > 8 && (
            <p className="border-t px-3 py-1.5 text-xs text-muted-foreground">{options.length} to choose from. Type to narrow it down.</p>
          )}
        </div>
      )}
    </div>
  );
}

// The dimmed hint for an event: its date in the first era it has one in ("20 ABF"), or nothing when undated.
export function eventDateHint(event) {
  const d = event?.era_dates?.[0];
  return d && d.year != null ? `${d.year.toLocaleString()} ${d.abbreviation}` : undefined;
}
