import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import settingsService from '../../settings/settingsService';
import npcService from '../../npcs/npcService';
import LinkedOrganizations from '@/organizations/LinkedOrganizations';
import locationService from '../../locations/locationService';
import sessionService from '../../sessions/sessionService';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import SearchSelect from '@/shared/components/SearchSelect';
import NothingToLink from '@/shared/components/NothingToLink';
import { Badge } from '@/components/ui/badge';
import {
  Loader2, Plus, Trash2, Clock, EyeOff, ArrowUp, ArrowDown, ArrowUpDown,
  ChevronDown, ChevronLeft, ChevronRight, Scroll, MoveRight, Users, CalendarDays, History,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useMediaQuery, SM_UP } from '@/shared/useMediaQuery';
import { useContentScope, scopeBasePath, isWorldScope, scopeKey } from '@/shared/contentScope';
import RevealControl from '@/shared/components/RevealControl';
import VisibilityButton from '@/shared/components/VisibilityButton';
import RevisionHistory from '@/shared/components/RevisionHistory';
import { DATE_QUALIFIERS, dateQualifierPrefix } from '../dateQualifier';
import { asPlayersSee, endEraDates, groupByDate, layoutTimeline, placeableEvents, spanEnd } from '../timelineLayout';

// ── Era date helpers ──────────────────────────────────────────────────────────

function formatOrdinal(n) {
  if (n === 1) return 'first';
  if (n === 2) return 'second';
  if (n === 3) return 'third';
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th'
    : n % 10 === 1 ? 'st'
    : n % 10 === 2 ? 'nd'
    : n % 10 === 3 ? 'rd'
    : 'th';
  return `${n.toLocaleString()}${suffix}`;
}

function formatDayLabel(monthName, day) {
  if (monthName && day != null) return `The ${formatOrdinal(day)} day of ${monthName}`;
  if (monthName) return monthName;
  if (day != null) return `The ${formatOrdinal(day)} day`;
  return null;
}

// `qualifier`: the event's date_qualifier — "Before" / "After" / "c." in front of the date (dateQualifier.js).
function EraDateList({ eraDates, qualifier }) {
  const prefix = dateQualifierPrefix(qualifier);
  if (!eraDates || eraDates.length === 0) {
    return (
      <span className="text-xs text-muted-foreground italic flex items-center gap-1">
        <Clock className="w-3 h-3" />Unknown date
      </span>
    );
  }
  const hasDetail = eraDates.some(d => d.month_name || d.day != null);
  if (hasDetail) {
    const first = eraDates.find(d => d.month_name || d.day != null) || eraDates[0];
    const label = formatDayLabel(first.month_name, first.day);
    return (
      <span className="text-xs text-muted-foreground italic">{prefix}{prefix ? label.replace(/^The /, 'the ') : label}</span>
    );
  }
  return (
    <span className="text-xs text-muted-foreground" data-testid="event-date">
      {prefix && <span className="text-foreground font-medium">{prefix}</span>}
      {eraDates.map((d, i) => (
        <span key={d.era_id}>
          {i > 0 && ' · '}
          <span className="text-foreground font-medium">{d.year.toLocaleString()} {d.abbreviation}</span>
        </span>
      ))}
    </span>
  );
}

// The end date in words, falling back to the start's era / year / month; null when the event has no end.
function endDateText(event, eras, calendarMonths) {
  const hasEndDate = event.end_day != null || event.end_month_order != null
    || event.end_year != null || event.end_era_id != null;
  if (!hasEndDate) return null;

  const endMonth = event.end_month_order ?? event.month_order;
  const monthEntry = calendarMonths?.find(m => m.order_index === endMonth);
  const monthLabel = endMonth != null ? (monthEntry?.name || `Month ${endMonth}`) : null;
  if (monthLabel != null || event.end_day != null) {
    return { text: formatDayLabel(monthLabel, event.end_day) || '?', isDetail: true };
  }

  const endYear = event.end_year ?? event.year;
  const endEra = eras.find(e => e.id === (event.end_era_id ?? event.era_id));
  const parts = [endYear?.toLocaleString(), endEra?.abbreviation].filter(Boolean);
  return { text: parts.join(' ') || '?', isDetail: false };
}

function EndDateLabel({ event, eras, calendarMonths }) {
  const end = endDateText(event, eras, calendarMonths);
  if (!end) return null;
  return (
    <span className="text-xs text-muted-foreground flex flex-col items-center gap-0.5">
      <ArrowDown className="w-3 h-3 shrink-0" />
      <span className={cn(end.isDetail && 'italic')}>{end.text}</span>
    </span>
  );
}

// An event's text on its card: all of it (Robert, 2026-12-21 — never cut to a snippet), with the writer's line breaks
// and spacing. Cards left of the line are right-aligned, which is unreadable for paragraphs, so longer text is not.
function EventText({ text }) {
  if (!text) return null;
  const isLong = text.includes('\n') || text.length > 160;
  return (
    <p className={cn('text-xs text-muted-foreground mt-1 whitespace-pre-wrap break-words', isLong && 'text-left')}>{text}</p>
  );
}

// ── Long events: the bar that holds a side while the event lasts (timelineLayout.js) ──────────────────────────────

const LANE_WIDTH = 28; // px a card moves outwards per bar on its side
const SIDE_PADDING = 12;
// A grid, not flex-1 halves: flex lets a side's extra padding push the centre line off centre. On a phone the left half
// is gone and the line runs down the left edge: layoutTimeline's `oneSide` puts every card on the right below `sm`.
const ROW_GRID = 'grid grid-cols-[0_2rem_minmax(0,1fr)] sm:grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)]';
// The column of a row's centre label (a date pill): on a phone it starts at the line and reads to the right.
const LABEL_COLUMN = 'flex flex-col items-start sm:items-center';
const laneIndent = (lanes) => SIDE_PADDING + lanes * LANE_WIDTH;
// 'start' begins behind the card, near its top: two cards in a row differ in height, and the bar must leave no gap
const BAR_PART = { start: 'top-12 bottom-0', through: 'inset-y-0', end: 'top-0 h-4' };

// One half of a timeline row: the bars running through it, and its card / label (`children`) moved clear of them.
function TimelineSide({ side, bars, indent = 0, className, children }) {
  const inner = side === 'left' ? 'right' : 'left'; // the edge next to the centre line
  return (
    <div
      className={cn('relative min-w-0 flex', side === 'left' ? 'justify-end' : 'justify-start', className)}
      style={{ [side === 'left' ? 'paddingRight' : 'paddingLeft']: laneIndent(indent) }}
    >
      {bars.filter(b => b.side === side).map(b => (
        <div
          key={b.event.id}
          data-testid={`span-bar-${b.event.id}`}
          title={b.event.title}
          className={cn('absolute w-3.5 flex justify-center', BAR_PART[b.part])}
          style={{ [inner]: laneIndent(b.lane) + 7 }}
        >
          <div className={cn('h-full bg-primary/60', b.thin ? 'w-0.5' : 'w-1')} />
        </div>
      ))}
      {children}
    </div>
  );
}

// A row's piece of the centre line, with its dot: filled for the start and the end of a long event, hollow for a moment.
function CenterDot({ filled, isFirst = false, isLast = false }) {
  return (
    <div className="flex flex-col items-center w-8 shrink-0">
      <div className={cn('w-0.5 flex-1 bg-border', isFirst && 'invisible')} />
      <div
        data-testid={filled ? 'dot-filled' : 'dot-hollow'}
        className={cn('w-4 h-4 rounded-full border-2 border-primary z-10 shrink-0 my-1', filled ? 'bg-primary' : 'bg-background')}
      />
      <div className={cn('w-0.5 flex-1 bg-border', isLast && 'invisible')} />
    </div>
  );
}

// ── Several events of one date ────────────────────────────────────────────────

// Their shared dot: a gold pill with the date, said once for all of them.
function SharedDatePill({ eraDates, qualifier, bars, isFirst }) {
  const detail = eraDates.find(d => d.month_name || d.day != null);
  const date = [
    detail && formatDayLabel(detail.month_name, detail.day),
    eraDates.map(d => `${d.year.toLocaleString()} ${d.abbreviation}`).join(' · '),
  ].filter(Boolean).join(', ');
  return (
    <div className={ROW_GRID} data-testid="shared-date">
      <TimelineSide side="left" bars={bars} />
      <div className={LABEL_COLUMN}>
        <div className={cn('w-0.5 h-5 bg-border self-center', isFirst && 'invisible')} />
        <div className="relative z-10 rounded-full bg-primary text-primary-foreground ring-4 ring-primary/25
                        font-bold px-5 py-1.5 whitespace-nowrap">
          {dateQualifierPrefix(qualifier)}{date || 'Unknown date'}
        </div>
        <div className="w-0.5 h-3 bg-primary/60 self-center" />
      </div>
      <TimelineSide side="right" bars={bars} />
    </div>
  );
}

// The ones that lasted a moment, after the ends of long events: side by side in one box across the line, wrapping when
// there are many. A bar that ends here runs into the top of the box.
function MomentsRow({ bars, isLast, lastOfDate, boxed, children }) {
  return (
    <div className="relative pb-3" data-testid="same-date-events">
      <div className={cn(ROW_GRID, 'absolute inset-0')}>
        <TimelineSide side="left" bars={bars} />
        <div className={cn('justify-self-center w-0.5 h-full', lastOfDate ? 'bg-border' : 'bg-primary/60', isLast && 'invisible')} />
        <TimelineSide side="right" bars={bars} />
      </div>
      <div className={cn(
        'relative z-10 max-w-full mx-auto flex flex-wrap justify-center gap-3',
        boxed && 'w-fit p-3 bg-background border border-primary/60 rounded-xl',
      )}>
        {children}
      </div>
    </div>
  );
}

// The line beside the long ones, tied to each card: they all hang from the shared dot above.
function SharedDateLine({ row, isLast }) {
  const { side, indent, also, lastOfDate } = row;
  const reach = (s) => {
    if (side === s) return laneIndent(indent);
    return also ? laneIndent(also.indent) : null;
  };
  const left = reach('left');
  const right = reach('right');
  return (
    <div className="relative flex flex-col items-center w-8 shrink-0">
      <div className="w-0.5 h-8 bg-primary/60" />
      <div className={cn('w-0.5 flex-1', lastOfDate ? 'bg-border' : 'bg-primary/60', isLast && 'invisible')} />
      <div
        className="absolute top-8 h-0.5 bg-primary/60"
        style={{ left: left == null ? '50%' : -left, right: right == null ? '50%' : -right }}
      />
    </div>
  );
}

// The GM's arrows for the order of events that share a date.
function MoveArrows({ title, onMove, isFirst, isLast }) {
  return (
    <div className="flex justify-end gap-1" onClick={e => e.stopPropagation()}>
      <Button size="sm" variant="ghost" className="h-6 w-6 p-0" aria-label={`Move ${title} earlier`}
        disabled={isFirst} onClick={() => onMove(-1)}><ChevronLeft className="w-3 h-3" /></Button>
      <Button size="sm" variant="ghost" className="h-6 w-6 p-0" aria-label={`Move ${title} later`}
        disabled={isLast} onClick={() => onMove(1)}><ChevronRight className="w-3 h-3" /></Button>
    </div>
  );
}

// "<title> ends": `date` is left out when a shared date pill has said it.
function SpanEndCard({ event, side, date, isGm }) {
  return (
    <div className={cn(
      'relative z-10 w-full max-w-xs bg-card border border-border rounded-lg shadow-sm p-3 text-xs text-muted-foreground',
      side === 'left' && 'text-right',
    )}>
      <p><span className="font-medium text-foreground">{event.title}</span> ends{date && ` · ${date}`}</p>
      <EventText text={event.end_description} />
      {isGm && partHidden(event, 'end') && <div className="mt-2"><HiddenPart>End not shared</HiddenPart></div>}
    </div>
  );
}

// The row where a long event's bar stops: a card of its own, with the bar running into its top edge.
function SpanEndRow({ row, eras, calendarMonths, isGm, isLast }) {
  const { event, side, indent, bars } = row;
  const card = (
    <SpanEndCard event={event} side={side} date={endDateText(event, eras, calendarMonths)?.text} isGm={isGm} />
  );
  return (
    <div className={ROW_GRID} data-testid={`span-end-${event.id}`}>
      <TimelineSide side="left" bars={bars} indent={side === 'left' ? indent : 0} className="items-start py-3">{side === 'left' && card}</TimelineSide>
      <CenterDot filled isLast={isLast} />
      <TimelineSide side="right" bars={bars} indent={side === 'right' ? indent : 0} className="items-start py-3">{side === 'right' && card}</TimelineSide>
    </div>
  );
}

// ── Era break (where one era gives way to another) ────────────────────────────

function EraBreak({ begins, ends, bars }) {
  const names = (list) => list.map(e => e.name).join(' · ');
  return (
    <div className="relative" data-testid="era-break">
      {/* Behind it: the centre line and any long event's bar carry on */}
      <div className={cn(ROW_GRID, 'absolute inset-0')}>
        <TimelineSide side="left" bars={bars} />
        <div className="justify-self-center w-0.5 h-full bg-border" />
        <TimelineSide side="right" bars={bars} />
      </div>
      <div className="relative z-10 flex items-center py-8">
        <div className="flex-1 h-0.5 bg-gradient-to-r from-transparent to-primary" />
        <div className="max-w-[70%] bg-background border-2 border-primary rounded-lg px-6 py-3 text-center">
          {ends.length > 0 && (
            <p className="text-xs uppercase tracking-wide text-muted-foreground">End of {names(ends)}</p>
          )}
          {begins.length > 0 && (
            <p className="text-xl font-bold text-primary">
              {begins.map(e => `${e.name} (${e.abbreviation})`).join(' · ')}
            </p>
          )}
        </div>
        <div className="flex-1 h-0.5 bg-gradient-to-l from-transparent to-primary" />
      </div>
    </div>
  );
}

// ── Year banner (shown on center line before a year group) ────────────────────

function YearBanner({ eraDates, bars }) {
  const yearLabel = eraDates
    .filter(d => d.year != null)
    .map(d => `${d.year.toLocaleString()} ${d.abbreviation}`)
    .join(' · ');

  return (
    <div className={ROW_GRID}>
      <TimelineSide side="left" bars={bars} />
      <div className={cn(LABEL_COLUMN, 'w-8 shrink-0')}>
        <div className="w-0.5 h-5 bg-border self-center" />
        <div className="relative z-10 bg-background border border-border/70 rounded-full
                        text-xs font-medium text-muted-foreground px-3 py-0.5 whitespace-nowrap">
          {yearLabel}
        </div>
        <div className="w-0.5 h-5 bg-border self-center" />
      </div>
      <TimelineSide side="right" bars={bars} />
    </div>
  );
}

// ── Era year span ─────────────────────────────────────────────────────────────

function eraYearSpan(era) {
  const fmt = n => n.toLocaleString();
  if (era.direction === 'ascending') {
    const end = era.era_end_absolute != null
      ? `${fmt(era.era_end_absolute - era.epoch_offset)} ${era.abbreviation}`
      : 'ongoing';
    return `1 ${era.abbreviation} – ${end}`;
  }
  const newest = `1 ${era.abbreviation}`;
  const oldest = era.era_start_absolute != null
    ? `${fmt(era.epoch_offset - era.era_start_absolute)} ${era.abbreviation}`
    : null;
  return oldest ? `${oldest} – ${newest}` : `ancient – ${newest}`;
}

// ── Event card (visual timeline) ──────────────────────────────────────────────

// What this reader may do to an event on this page: { edit, del, share, history }. The GM (outside player view)
// everything; a player what the server says of that event (`can_edit` / `can_delete`: one they made, or were given
// edit rights on) — and its History when they can edit it, as on a location.
// The server enforces it — this only shows the controls.
const NO_RIGHTS = { edit: false, del: false, share: false, history: false };

function EventControls({ event, rights, className, onEdit, onDelete, onShare, onHistory }) {
  if (!rights.edit && !rights.del && !rights.share && !rights.history) return null;
  return (
    <div className={cn('flex flex-wrap items-center gap-1 mt-2', className)} onClick={e => e.stopPropagation()}>
      {rights.edit && (
        <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => onEdit(event)}>Edit</Button>
      )}
      {rights.share && (
        <VisibilityButton size="xs" onClick={() => onShare(event)} shared={event.is_shared} name={event.title} />
      )}
      {rights.history && (
        <Button size="sm" variant="ghost" className="h-6 px-2 text-xs gap-1" aria-label={`History of ${event.title}`}
          onClick={() => onHistory(event)}>
          <History className="w-3 h-3" />History
        </Button>
      )}
      {rights.del && (
        <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-destructive hover:text-destructive"
          aria-label={`Delete ${event.title}`} onClick={() => onDelete(event)}>
          <Trash2 className="w-3 h-3" />
        </Button>
      )}
    </div>
  );
}

// The GM's marker for a part of a SHARED event that nobody has been shown (an unshared event says so as a whole).
const partHidden = (event, section) => event.is_shared === true && event.shared_sections
  && !event.shared_sections.includes(section);

function HiddenPart({ children }) {
  return <Badge variant="outline" className="text-xs gap-1 py-0"><EyeOff className="w-3 h-3" />{children}</Badge>;
}

function TimelineEventCard({
  event, eraDates, side, eras, calendarMonths, isGm, rights, scope, npcs, locations, hasEndRow,
  sharesDate, arrows, expanded, onToggle, onEdit, onDelete, onShare, onHistory, onNotesSaved,
}) {
  const isSpan = event.end_absolute_year != null || event.end_year != null
    || event.end_day != null || event.end_month_order != null;
  const showEnd = isSpan && !hasEndRow; // a held side says when it ends in its own row
  const startHidden = isGm && partHidden(event, 'start') && event.year != null;
  const showDate = !sharesDate || showEnd || event.endOnly; // events sharing a date have it on their shared dot

  return (
    <div
      id={`timeline-event-${event.id}`}
      className={cn(
        'relative z-10 w-full max-w-xs bg-card border border-border rounded-lg shadow-sm overflow-hidden',
        'hover:shadow-md hover:border-primary/40 transition-all duration-150 cursor-pointer',
        expanded && 'border-primary/40 shadow-md',
      )}
      onClick={onToggle}
    >
      <div className={cn('p-3', side === 'left' ? 'text-right' : 'text-left')}>
        {arrows}
        {/* Date */}
        {showDate && <div className={cn(
          'mb-1.5',
          showEnd
            ? 'flex flex-col items-center gap-0.5 w-full'
            : cn('flex items-center gap-1 flex-wrap', side === 'left' ? 'justify-end' : 'justify-start'),
        )}>
          {event.endOnly && <span className="text-xs text-muted-foreground">Ended</span>}
          <EraDateList eraDates={eraDates} qualifier={event.date_qualifier} />
          {showEnd && <EndDateLabel event={event} eras={eras} calendarMonths={calendarMonths} />}
        </div>}

        {/* Title */}
        <p className="font-semibold text-sm leading-snug">{event.title}</p>

        {/* The whole description: a year where a lot happened should look like one */}
        <EventText text={event.description} />

        {/* Badges */}
        {((isGm && event.is_shared === false) || startHidden || isSpan) && (
          <div className={cn('flex gap-1 mt-2 flex-wrap', side === 'left' ? 'justify-end' : 'justify-start')}>
            {isGm && event.is_shared === false && (
              <Badge variant="outline" className="text-xs gap-1 py-0">
                <EyeOff className="w-3 h-3" />Not shared
              </Badge>
            )}
            {startHidden && <HiddenPart>Beginning not shared</HiddenPart>}
            {isSpan && (
              <Badge variant="secondary" className="text-xs py-0">Span</Badge>
            )}
          </div>
        )}

        {/* Inline controls: the GM's, or a player's on an event they may edit / delete */}
        <EventControls event={event} rights={rights} className={side === 'left' ? 'justify-end' : 'justify-start'}
          onEdit={onEdit} onDelete={onDelete} onShare={onShare} onHistory={onHistory} />
      </div>

      {expanded && (
        <div className="px-3 pb-3 border-t border-border" onClick={e => e.stopPropagation()}>
          <ExpandedEventDetail
            event={event}
            scope={scope}
            isGm={isGm}
            npcs={npcs}
            locations={locations}
            onNotesSaved={onNotesSaved}
            hasEndRow={hasEndRow}
          />
        </div>
      )}
    </div>
  );
}

// ── Expanded event detail (NPC/location/session links + GM notes) ─────────────

function ExpandedEventDetail({ event, scope, isGm, npcs, locations, onNotesSaved, hasEndRow = false }) {
  const navigate = useNavigate();
  const [linkedNpcs, setLinkedNpcs] = useState([]);
  const [linkedLocations, setLinkedLocations] = useState([]);
  const [linkedSessions, setLinkedSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [addNpcId, setAddNpcId] = useState('__none__');
  const [addNpcDesc, setAddNpcDesc] = useState('');
  const [addLocId, setAddLocId] = useState('__none__');
  const [addLocDesc, setAddLocDesc] = useState('');
  const [savingNpc, setSavingNpc] = useState(false);
  const [savingLoc, setSavingLoc] = useState(false);
  const [savedNotes, setSavedNotes] = useState(event.gm_notes || '');
  const [gmNotes, setGmNotes] = useState(event.gm_notes || '');
  const [savingNotes, setSavingNotes] = useState(false);
  const [error, setError] = useState('');
  const gmNotesDirty = gmNotes !== savedNotes;

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [n, l, s] = await Promise.all([
          settingsService.getEventNpcs(scope, event.id),
          settingsService.getEventLocations(scope, event.id),
          (isWorldScope(scope) ? Promise.resolve([]) : sessionService.listSessions(scope, { event_id: event.id })).catch(() => []),
        ]);
        setLinkedNpcs(n);
        setLinkedLocations(l);
        setLinkedSessions(s);
      } catch {
        setError('Failed to load linked content');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [scope, event.id]);

  const handleAddNpc = async () => {
    if (addNpcId === '__none__') return;
    setSavingNpc(true);
    try {
      const link = await settingsService.addEventNpc(scope, event.id, {
        npc_id: Number(addNpcId),
        description: addNpcDesc.trim() || undefined,
      });
      setLinkedNpcs(prev => [...prev, link]);
      setAddNpcId('__none__');
      setAddNpcDesc('');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to link NPC');
    } finally {
      setSavingNpc(false);
    }
  };

  const handleRemoveNpc = async (linkId) => {
    try {
      await settingsService.removeEventNpc(scope, event.id, linkId);
      setLinkedNpcs(prev => prev.filter(n => n.id !== linkId));
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to remove NPC');
    }
  };

  const handleAddLocation = async () => {
    if (addLocId === '__none__') return;
    setSavingLoc(true);
    try {
      const link = await settingsService.addEventLocation(scope, event.id, {
        location_id: Number(addLocId),
        description: addLocDesc.trim() || undefined,
      });
      setLinkedLocations(prev => [...prev, link]);
      setAddLocId('__none__');
      setAddLocDesc('');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to link location');
    } finally {
      setSavingLoc(false);
    }
  };

  const handleRemoveLocation = async (linkId) => {
    try {
      await settingsService.removeEventLocation(scope, event.id, linkId);
      setLinkedLocations(prev => prev.filter(l => l.id !== linkId));
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to remove location');
    }
  };

  const handleSaveGmNotes = async () => {
    setSavingNotes(true);
    try {
      const toSave = gmNotes.trim() || null;
      await settingsService.updateEvent(scope, event.id, { gm_notes: toSave });
      setSavedNotes(toSave || '');
      onNotesSaved?.(event.id, toSave);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save notes');
    } finally {
      setSavingNotes(false);
    }
  };

  if (loading) return <div className="py-3 flex justify-center"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>;

  const linkedNpcIds = new Set(linkedNpcs.map(n => n.npc_id));
  const linkedLocIds = new Set(linkedLocations.map(l => l.location_id));
  // null = the list failed to load
  const availableNpcs = (npcs ?? []).filter(n => !linkedNpcIds.has(n.id));
  const availableLocs = (locations ?? []).filter(l => !linkedLocIds.has(l.id));

  return (
    <div className="pt-3 space-y-4">
      {error && <p className="text-xs text-destructive">{error}</p>}

      {/* Normally shown in the event's "ends" row; an event without one (no date) says it here */}
      {event.end_description && !hasEndRow && (
        <EventText text={event.end_description} />
      )}

      {/* NPCs */}
      {(isGm || linkedNpcs.length > 0) && (
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">NPCs</p>
          {linkedNpcs.length === 0 && <p className="text-xs text-muted-foreground">None linked.</p>}
          <div className="space-y-1">
            {linkedNpcs.map(link => (
              <div key={link.id} className="flex items-center gap-2 text-sm">
                <button className="flex-1 text-left hover:underline text-primary/90"
                  onClick={() => navigate(`${scopeBasePath(scope)}/npcs/${link.npc_id}`)}>
                  {link.npc_name}
                </button>
                {link.description && <span className="text-xs text-muted-foreground">{link.description}</span>}
                {isGm && (
                  <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-destructive hover:text-destructive"
                    onClick={() => handleRemoveNpc(link.id)}>
                    <Trash2 className="w-3 h-3" />
                  </Button>
                )}
              </div>
            ))}
          </div>
          {isGm && availableNpcs.length === 0 && (
            <NothingToLink what="NPCs" to={`${scopeBasePath(scope)}/npcs`}
              anyLinked={linkedNpcs.length > 0} failed={npcs === null} />
          )}
          {isGm && availableNpcs.length > 0 && (
            <div className="flex gap-2 mt-2">
              <div className="flex-1 min-w-0">
                <SearchSelect value={addNpcId} onValueChange={setAddNpcId} className="h-7 text-xs" placeholder="Add NPC…"
                  aria-label="NPC to add"
                  options={availableNpcs.map(n => ({ value: String(n.id), label: n.name, hint: n.occupation || undefined }))} />
              </div>
              <Input className="h-7 text-xs w-28" placeholder="Role / note"
                value={addNpcDesc} onChange={e => setAddNpcDesc(e.target.value)} />
              <Button size="sm" className="h-7" onClick={handleAddNpc} disabled={savingNpc || addNpcId === '__none__'}>
                {savingNpc ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Locations */}
      {(isGm || linkedLocations.length > 0) && (
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">Locations</p>
          {linkedLocations.length === 0 && <p className="text-xs text-muted-foreground">None linked.</p>}
          <div className="space-y-1">
            {linkedLocations.map(link => (
              <div key={link.id} className="flex items-center gap-2 text-sm">
                <button className="flex-1 text-left hover:underline text-primary/90"
                  onClick={() => navigate(`${scopeBasePath(scope)}/locations/${link.location_id}`)}>
                  {link.location_name}
                </button>
                {link.description && <span className="text-xs text-muted-foreground">{link.description}</span>}
                {isGm && (
                  <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-destructive hover:text-destructive"
                    onClick={() => handleRemoveLocation(link.id)}>
                    <Trash2 className="w-3 h-3" />
                  </Button>
                )}
              </div>
            ))}
          </div>
          {isGm && availableLocs.length === 0 && (
            <NothingToLink what="locations" to={`${scopeBasePath(scope)}/locations`}
              anyLinked={linkedLocations.length > 0} failed={locations === null} />
          )}
          {isGm && availableLocs.length > 0 && (
            <div className="flex gap-2 mt-2">
              <div className="flex-1 min-w-0">
                <SearchSelect value={addLocId} onValueChange={setAddLocId} className="h-7 text-xs" placeholder="Add location…"
                  aria-label="Location to add"
                  options={availableLocs.map(l => ({ value: String(l.id), label: l.name, hint: l.location_type || undefined }))} />
              </div>
              <Input className="h-7 text-xs w-28" placeholder="Note"
                value={addLocDesc} onChange={e => setAddLocDesc(e.target.value)} />
              <Button size="sm" className="h-7" onClick={handleAddLocation} disabled={savingLoc || addLocId === '__none__'}>
                {savingLoc ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
              </Button>
            </div>
          )}
        </div>
      )}

      <LinkedOrganizations contentType="timeline_event" contentId={event.id} canManage={isGm} />

      {/* Sessions */}
      {!isWorldScope(scope) && (isGm || linkedSessions.length > 0) && (
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 flex items-center gap-1">
            <Scroll className="w-3 h-3" />Sessions
          </p>
          {linkedSessions.length === 0 ? (
            <p className="text-xs text-muted-foreground">No sessions linked.</p>
          ) : (
            <div className="space-y-1">
              {linkedSessions.map(s => (
                <div key={s.id} className="flex items-center justify-between gap-2 text-sm">
                  <button className="flex-1 text-left hover:underline text-primary/90"
                    onClick={() => navigate(`${scopeBasePath(scope)}/sessions/${s.id}`)}>
                    {s.session_number != null ? `#${s.session_number} — ` : ''}{s.title}
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    {s.real_world_date && <span className="text-xs text-muted-foreground">{s.real_world_date}</span>}
                    {isGm && s.is_shared === false && (
                      <Badge variant="outline" className="text-xs gap-1 py-0">
                        <EyeOff className="w-3 h-3" />Not shared
                      </Badge>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* GM Notes */}
      {isGm && (
        <div className="rounded-md border border-amber-500/40 p-3 space-y-2">
          <p className="text-xs font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wide">
            GM Notes — Private
          </p>
          <Textarea rows={3} className="text-sm focus-visible:ring-amber-400"
            placeholder="Private notes…"
            value={gmNotes} onChange={e => setGmNotes(e.target.value)} />
          {gmNotesDirty && (
            <div className="flex gap-2 justify-end">
              <Button size="sm" variant="outline" className="h-7 text-xs"
                onClick={() => setGmNotes(savedNotes)} disabled={savingNotes}>Reset</Button>
              <Button size="sm" className="h-7 text-xs"
                onClick={handleSaveGmNotes} disabled={savingNotes}>
                {savingNotes && <Loader2 className="w-3 h-3 mr-1 animate-spin" />}Save
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Date fields of the event form ─────────────────────────────────────────────

// Era, year, month, day of the start (`prefix` '') or the end ('end_'). A day only means something in a month, so it
// waits for one (Robert, 2026-12-21); an older event dated to a day alone can still be corrected.
function EventDateFields({ form, setField, eras, months, prefix = '', label = '' }) {
  const value = (key) => form[`${prefix}${key}`];
  const set = (key, v) => setField(`${prefix}${key}`, v);
  const digits = (v) => v.replace(/,/g, '');
  const hasMonth = value('month_order') !== '';
  const sorted = [...months].sort((a, b) => a.order_index - b.order_index);

  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-2">
      <div className="space-y-1">
        <Label className="text-xs">Era</Label>
        <Select value={value('era_id')} onValueChange={v => set('era_id', v)}>
          <SelectTrigger className="h-8 text-xs">
            <SelectValue placeholder="Era" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">— None —</SelectItem>
            {eras.map(e => <SelectItem key={e.id} value={String(e.id)}>{e.name} ({e.abbreviation})</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Year</Label>
        <Input className="h-8 text-xs" type="text" inputMode="numeric" aria-label={`${label}Year`}
          value={value('year')} onChange={e => set('year', digits(e.target.value))} />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Month</Label>
        <Select
          value={hasMonth ? String(value('month_order')) : '__none__'}
          onValueChange={v => {
            set('month_order', v === '__none__' ? '' : v);
            if (v === '__none__') set('day', '');
          }}
          disabled={sorted.length === 0}
        >
          <SelectTrigger className="h-8 text-xs" aria-label={`${label}Month`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">{sorted.length === 0 ? 'No months in the calendar' : '— None —'}</SelectItem>
            {sorted.map(m => (
              <SelectItem key={m.id} value={String(m.order_index)}>{m.name || `Month ${m.order_index}`}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Day</Label>
        <Input className="h-8 text-xs" type="text" inputMode="numeric" aria-label={`${label}Day`}
          disabled={!hasMonth && value('day') === ''} placeholder={hasMonth ? '' : 'Pick a month'}
          value={value('day')} onChange={e => set('day', digits(e.target.value))} />
      </div>
    </div>
  );
}

// ── Event form dialog (create + edit) ─────────────────────────────────────────

// `editableFields`: a player's — the fields they may change (the server's list); null for the GM (everything).
function EventFormDialog({ open, onClose, eras, months = [], event, onSave, editableFields = null }) {
  const isEdit = !!event;
  const isGm = editableFields === null;
  const may = (field) => editableFields === null || editableFields.includes(field);
  const [form, setForm] = useState({
    title: event?.title ?? '',
    description: event?.description ?? '',
    era_id: event?.era_id ? String(event.era_id) : '__none__',
    year: event?.year ?? '',
    month_order: event?.month_order ?? '',
    day: event?.day ?? '',
    date_qualifier: event?.date_qualifier ?? 'on',
    end_era_id: event?.end_era_id ? String(event.end_era_id) : '__none__',
    end_year: event?.end_year ?? '',
    end_month_order: event?.end_month_order ?? '',
    end_day: event?.end_day ?? '',
    end_description: event?.end_description ?? '',
    gm_notes: event?.gm_notes ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const f = (key, val) => setForm(prev => ({ ...prev, [key]: val }));
  const num = (v) => v !== '' ? Number(String(v).replace(/,/g, '')) : null;

  const hasEnd = form.end_era_id !== '__none__' || form.end_year !== '' || form.end_month_order !== '' || form.end_day !== '';

  const handleSave = async () => {
    if (!form.title.trim()) return;
    setSaving(true);
    setError('');
    try {
      const payload = {
        title: form.title.trim(),
        ...(may('description') ? { description: form.description.trim() || null } : {}),
        ...(may('end_description') ? { end_description: form.end_description.trim() || null } : {}),
        ...(may('year') ? {
          era_id: form.era_id !== '__none__' ? Number(form.era_id) : null,
          year: num(form.year),
          month_order: num(form.month_order),
          day: num(form.day),
          date_qualifier: form.date_qualifier,
        } : {}),
        ...(may('end_year') ? {
          end_era_id: form.end_era_id !== '__none__' ? Number(form.end_era_id) : null,
          end_year: num(form.end_year),
          end_month_order: num(form.end_month_order),
          end_day: num(form.end_day),
        } : {}),
        ...(isGm ? { gm_notes: form.gm_notes.trim() || null } : {}),
      };
      await onSave(payload);
      onClose();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save event');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit' : 'New'} Timeline Event</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2 max-h-[70vh] overflow-y-auto pr-1">
          {error && <p className="text-sm text-destructive">{error}</p>}

          <div className="space-y-1">
            <Label>Title <span className="text-destructive">*</span></Label>
            <Input value={form.title} onChange={e => f('title', e.target.value)} />
          </div>

          {may('description') && (
            <div className="space-y-1">
              <Label>Description</Label>
              <Textarea rows={3} value={form.description}
                onChange={e => f('description', e.target.value)}
                placeholder="What happened?" />
            </div>
          )}

          {/* Start date */}
          {may('year') && <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Start Date</p>
            {/* Timing: for lore dated only loosely — "Before 30,000 BBF" (Robert, 2026-12-17) */}
            <div className="space-y-1 mb-2 w-44">
              <Label className="text-xs">Timing</Label>
              <Select value={form.date_qualifier} onValueChange={v => f('date_qualifier', v)}>
                <SelectTrigger className="h-8 text-xs" aria-label="Timing">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DATE_QUALIFIERS.map(q => <SelectItem key={q.value} value={q.value}>{q.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <EventDateFields form={form} setField={f} eras={eras} months={months} />
          </div>}

          {/* End date */}
          {may('end_year') && <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">
              End Date <span className="text-muted-foreground font-normal normal-case">(optional — leave blank for a point-in-time event)</span>
            </p>
            <EventDateFields form={form} setField={f} eras={eras} months={months} prefix="end_" label="End " />
          </div>}

          {may('end_description') && (hasEnd || form.end_description) && (
            <div className="space-y-1">
              <Label htmlFor="event-end-description">
                End description <span className="text-muted-foreground font-normal">(optional)</span>
              </Label>
              <Textarea id="event-end-description" rows={3} value={form.end_description}
                onChange={e => f('end_description', e.target.value)}
                placeholder="How did it end?" />
            </div>
          )}

          {isGm && (
            <div className="rounded-md border border-amber-500/40 p-3 space-y-2">
              <Label htmlFor="event-gm-notes"
                className="text-xs font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wide">
                GM Notes — Private
              </Label>
              <Textarea id="event-gm-notes" rows={3} className="text-sm focus-visible:ring-amber-400"
                placeholder="Private notes…"
                value={form.gm_notes} onChange={e => f('gm_notes', e.target.value)} />
            </div>
          )}

          {!isEdit && (
            <p className="text-xs text-muted-foreground">
              New events are shared with no one. Use the event&apos;s share button to choose who knows of it.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving || !form.title.trim()}>
            {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            {isEdit ? 'Save' : 'Create'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Era management ────────────────────────────────────────────────────────────

function deriveOldestYear(era) {
  if (era.direction === 'ascending') {
    return era.era_end_absolute != null ? String(era.era_end_absolute - era.epoch_offset) : '';
  }
  return era.era_start_absolute != null ? String(era.epoch_offset - era.era_start_absolute) : '';
}

function EraManagementRow({ era, isGm, eraSort, isFirst, isLast, onMoveUp, onMoveDown, onUpdate, onDelete, onShare }) {
  const [showEdit, setShowEdit] = useState(false);
  const [form, setForm] = useState({
    name: era.name, abbreviation: era.abbreviation,
    is_current: era.is_current,
    era_oldest_year: deriveOldestYear(era),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (showEdit) {
      setForm({
        name: era.name, abbreviation: era.abbreviation,
        is_current: era.is_current,
        era_oldest_year: deriveOldestYear(era),
      });
      setError('');
    }
  }, [showEdit, era]);

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      await onUpdate(era.id, {
        ...form,
        era_oldest_year: form.era_oldest_year !== '' ? Number(form.era_oldest_year) : null,
      });
      setShowEdit(false);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update era');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex items-center gap-2 px-3 py-2 rounded-md border border-border bg-card flex-wrap">
      <span className="font-medium text-sm">{era.name}</span>
      <span className="text-xs text-muted-foreground">({era.abbreviation})</span>
      {era.is_primary && <Badge variant="default" className="text-xs">Primary</Badge>}
      {era.is_current && <Badge variant="secondary" className="text-xs">Current</Badge>}
      <Badge variant="outline" className="text-xs">{era.direction}</Badge>
      {isGm && era.is_shared === true && <Badge variant="outline" className="text-xs">Shared</Badge>}
      {isGm && era.is_shared === false && <span className="text-xs text-muted-foreground italic">Not shared</span>}
      <span className="text-xs text-muted-foreground hidden sm:inline">{eraYearSpan(era)}</span>

      {isGm && (
        <div className="ml-auto flex items-center gap-1">
          {eraSort === 'manual' && (
            <>
              <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={onMoveUp} disabled={isFirst}
                title="Move up">
                <ArrowUp className="w-3.5 h-3.5" />
              </Button>
              <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={onMoveDown} disabled={isLast}
                title="Move down">
                <ArrowDown className="w-3.5 h-3.5" />
              </Button>
            </>
          )}
          <VisibilityButton onClick={() => onShare(era)} shared={era.is_shared} name={era.name} />
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setShowEdit(true)}>Edit</Button>
          <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive hover:text-destructive"
            onClick={() => onDelete(era.id)}>
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      <Dialog open={showEdit} onOpenChange={setShowEdit}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit Era</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Name</Label>
                <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label>Abbreviation</Label>
                <Input value={form.abbreviation} onChange={e => setForm(f => ({ ...f, abbreviation: e.target.value }))} />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <input type="checkbox" id={`era-cur-${era.id}`}
                  checked={form.is_current} onChange={e => setForm(f => ({ ...f, is_current: e.target.checked }))} />
                <label htmlFor={`era-cur-${era.id}`} className="text-sm">Current era</label>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Timeline stops at year</Label>
              <Input type="text" inputMode="numeric" placeholder="open-ended"
                value={form.era_oldest_year}
                onChange={e => setForm(f => ({ ...f, era_oldest_year: e.target.value.replace(/,/g, '') }))} />
              <p className="text-xs text-muted-foreground">
                {era.direction === 'ascending'
                  ? 'Highest year this era tracks. Leave blank for ongoing.'
                  : 'Oldest year in this era\'s numbering. Leave blank for no defined start.'}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEdit(false)} disabled={saving}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving || !form.name.trim()}>
              {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Add era dialog (simplified — primary only) ────────────────────────────────

function AddEraDialog({ open, onClose, eras, onSave }) {
  const hasPrimary = eras.some(e => e.is_primary);
  const [form, setForm] = useState({
    name: '', abbreviation: '', direction: 'ascending',
    anchor_era_id: '__none__', anchor_era_year: '', anchor_this_year: '',
    is_current: false,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    if (!form.name.trim() || !form.abbreviation.trim()) return;
    setSaving(true);
    setError('');
    try {
      const payload = {
        name: form.name.trim(),
        abbreviation: form.abbreviation.trim(),
        direction: form.direction,
        is_current: form.is_current,
      };
      if (hasPrimary) {
        if (form.anchor_era_id === '__none__' || !form.anchor_era_year) {
          setError('Anchor era and year are required for non-primary eras.');
          setSaving(false);
          return;
        }
        payload.anchor_era_id = Number(form.anchor_era_id);
        payload.anchor_era_year = Number(form.anchor_era_year);
        if (form.anchor_this_year !== '') {
          payload.anchor_this_year = Number(form.anchor_this_year);
        }
      }
      await onSave(payload);
      onClose();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create era');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{hasPrimary ? 'Add Era' : 'Create Primary Era'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Name <span className="text-destructive">*</span></Label>
              <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label>Abbreviation <span className="text-destructive">*</span></Label>
              <Input value={form.abbreviation} onChange={e => setForm(f => ({ ...f, abbreviation: e.target.value }))} />
            </div>
          </div>
          {hasPrimary && (
            <div className="space-y-1">
              <Label>Direction</Label>
              <Select value={form.direction} onValueChange={v => setForm(f => ({ ...f, direction: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ascending">Ascending (forward-counting)</SelectItem>
                  <SelectItem value="descending">Descending (backward-counting)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          {hasPrimary && (
            <>
              <div className="space-y-1">
                <Label>Anchor era <span className="text-destructive">*</span></Label>
                <Select value={form.anchor_era_id} onValueChange={v => setForm(f => ({ ...f, anchor_era_id: v }))}>
                  <SelectTrigger><SelectValue placeholder="Select era" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">— None —</SelectItem>
                    {eras.map(e => <SelectItem key={e.id} value={String(e.id)}>{e.name} ({e.abbreviation})</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Anchor year (in that era) <span className="text-destructive">*</span></Label>
                  <Input type="text" inputMode="numeric" value={form.anchor_era_year}
                    onChange={e => setForm(f => ({ ...f, anchor_era_year: e.target.value.replace(/,/g, '') }))} />
                </div>
                <div className="space-y-1">
                  <Label>Corresponding year (in this era)</Label>
                  <Input type="text" inputMode="numeric"
                    placeholder={form.direction === 'descending' ? 'blank = transition' : ''}
                    value={form.anchor_this_year}
                    onChange={e => setForm(f => ({ ...f, anchor_this_year: e.target.value.replace(/,/g, '') }))} />
                </div>
              </div>
            </>
          )}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <input type="checkbox" id="add-era-cur"
                checked={form.is_current} onChange={e => setForm(f => ({ ...f, is_current: e.target.checked }))} />
              <label htmlFor="add-era-cur" className="text-sm">Current era</label>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving || !form.name.trim() || !form.abbreviation.trim()}>
            {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Visual timeline ───────────────────────────────────────────────────────────

function VisualTimeline({
  events, eras, calendarMonths, scope, isGm, rightsOf = () => NO_RIGHTS, focusId = null,
  npcs, locations, onEdit, onDelete, onShare, onHistory, onNotesSaved, onReorder,
}) {
  // An event linked from a character sheet or an NPC (`?event=<id>`) opens expanded.
  const [expandedId, setExpandedId] = useState(focusId);
  // A phone has no room for two columns of cards: one side of the line (the layout and ROW_GRID switch together at sm)
  const oneSide = !useMediaQuery(SM_UP);

  const datedEvents = placeableEvents(events, eras, calendarMonths);
  const onLine = new Set(datedEvents.map(e => e.id));
  const undatedEvents = events.filter(e => !onLine.has(e.id));
  const original = (event) => events.find(e => e.id === event.id) ?? event; // never the dated copy of an end-only event

  // Build render items: the layout's rows, with year banners before detailed-date events
  const renderItems = [];
  const filterEraDates = (eraDates) =>
    isGm ? (eraDates ?? []) : (eraDates ?? []).filter(d => d.is_shared !== false);

  let lastYearKey = null;
  layoutTimeline(datedEvents, eras, { oneSide }).forEach(row => {
    if (row.type === 'era') {
      renderItems.push({ type: 'era', key: `era-${[...row.ends, ...row.begins].map(e => e.id).join('-')}`, row });
      return;
    }
    if (row.type === 'moments' || row.sameDate) {
      const { id } = (row.events ? [...row.events, ...row.ends] : [row.event])[0];
      renderItems.push({ type: row.type, key: `${row.type}-${id}`, row });
      return;
    }
    const { event } = row;
    if (row.type === 'end') {
      renderItems.push({ type: 'end', key: `end-${event.id}`, row });
      return;
    }
    const visibleEraDates = filterEraDates(row.atEnd ? endEraDates(event, eras, calendarMonths) : event.era_dates);
    if (row.type === 'date') {
      renderItems.push({ type: 'date', key: `date-${row.atEnd ? 'end-' : ''}${event.id}`, row, visibleEraDates });
      lastYearKey = String(row.atEnd ? spanEnd(event, eras).year : event.absolute_year); // the pill has said the year
      return;
    }
    const hasDetail = visibleEraDates.some(d => d.month_name || d.day != null);
    if (hasDetail) {
      const yearKey = String(event.absolute_year);
      if (yearKey !== lastYearKey) {
        renderItems.push({ type: 'yearBanner', key: `banner-${yearKey}`, eraDates: visibleEraDates,
          bars: row.bars.filter(b => b.part === 'through') });
        lastYearKey = yearKey;
      }
    } else {
      lastYearKey = null;
    }
    renderItems.push({ type: 'event', key: `event-${event.id}`, row, visibleEraDates });
  });

  // Events sharing a date are ordered within their own row(s): the momentary ones, and the long ones below them
  const dateGroups = groupByDate(datedEvents).filter(g => g.length > 1).map(group => {
    const long = group.filter(e => spanEnd(e, eras));
    return [group.filter(e => !long.includes(e)), long];
  });
  const arrowsFor = (event) => {
    const parts = dateGroups.find(g => g.some(part => part.includes(event)));
    if (!parts) return null; // it shares its date only with the end of a long event, which has no order to change
    const part = parts.find(p => p.includes(event));
    // An event known only by its end has a different date on the server, so its group cannot be ordered
    if (!isGm || !onReorder || part.length < 2 || part.some(e => e.endOnly)) return null;
    const at = part.indexOf(event);
    const move = (step) => {
      const moved = [...part];
      [moved[at], moved[at + step]] = [moved[at + step], moved[at]];
      onReorder(parts.flatMap(p => (p === part ? moved : p)).map(e => e.id));
    };
    return <MoveArrows title={event.title} onMove={move} isFirst={at === 0} isLast={at === part.length - 1} />;
  };

  const toggleExpand = (id) => setExpandedId(prev => (prev === id ? null : id));

  const renderCard = (event, side, extra) => (
    <TimelineEventCard
      key={event.id}
      event={event} eraDates={filterEraDates(event.era_dates)} side={side} eras={eras} calendarMonths={calendarMonths}
      isGm={isGm} rights={rightsOf(event)} scope={scope} npcs={npcs} locations={locations}
      expanded={expandedId === event.id} onToggle={() => toggleExpand(event.id)}
      onEdit={e => onEdit(original(e))} onDelete={onDelete} onShare={onShare} onHistory={onHistory}
      onNotesSaved={onNotesSaved}
      {...extra}
    />
  );

  if (datedEvents.length === 0 && undatedEvents.length === 0) {
    return (
      <div className="text-center py-16 text-muted-foreground">
        <Clock className="w-10 h-10 mx-auto mb-3 opacity-30" />
        <p className="text-sm">No events yet.{isGm ? ' Add your first event above.' : ''}</p>
      </div>
    );
  }

  return (
    <div className="py-8">
      {/* Dated events — visual center line */}
      {datedEvents.length > 0 && (
        <div className="relative">
          {renderItems.map((item, itemIdx) => {
            const isLast = itemIdx === renderItems.length - 1;
            if (item.type === 'era') {
              return <EraBreak key={item.key} begins={item.row.begins} ends={item.row.ends} bars={item.row.bars} />;
            }
            if (item.type === 'yearBanner') {
              return <YearBanner key={item.key} eraDates={item.eraDates} bars={item.bars} />;
            }
            if (item.type === 'end') {
              return (
                <SpanEndRow key={item.key} row={item.row} eras={eras} calendarMonths={calendarMonths}
                  isGm={isGm} isLast={isLast} />
              );
            }

            const { row } = item;
            if (item.type === 'date') {
              return (
                <SharedDatePill key={item.key} eraDates={item.visibleEraDates} qualifier={row.atEnd ? 'on' : row.event.date_qualifier}
                  bars={row.bars} isFirst={itemIdx === 0} />
              );
            }
            if (item.type === 'moments') {
              return (
                <MomentsRow key={item.key} bars={row.bars} isLast={isLast} lastOfDate={row.lastOfDate}
                  boxed={row.ends.length + row.events.length > 1}>
                  {row.ends.map(e => (
                    <div key={`end-${e.id}`} data-testid={`span-end-${e.id}`} className="flex flex-1 basis-60 max-w-xs">
                      <SpanEndCard event={e} side="right" isGm={isGm} />
                    </div>
                  ))}
                  {row.events.map(e => (
                    <div key={e.id} className="flex flex-1 basis-60 max-w-xs">
                      {renderCard(e, 'right', { sharesDate: true, arrows: arrowsFor(e) })}
                    </div>
                  ))}
                </MomentsRow>
              );
            }

            const { event, side, indent, bars, also, sameDate } = row;
            const isSpan = event.end_absolute_year !== null || event.end_year != null
              || event.end_day != null || event.end_month_order != null;
            const half = (s) => {
              const placed = side === s ? row : (also?.side === s ? also : null);
              return (
                <TimelineSide side={s} bars={bars} indent={placed?.indent ?? 0} className="items-start py-3 min-h-20">
                  {placed && renderCard(placed.event, s, {
                    hasEndRow: bars.some(b => b.part === 'start' && b.event === placed.event),
                    ...(sameDate ? { sharesDate: true, arrows: arrowsFor(placed.event) } : {}),
                  })}
                </TimelineSide>
              );
            };

            return (
              <div key={item.key} className={ROW_GRID}>
                {half('left')}
                {sameDate
                  ? <SharedDateLine row={{ side, indent, also, lastOfDate: row.lastOfDate }} isLast={isLast} />
                  : <CenterDot filled={isSpan} isFirst={itemIdx === 0} isLast={isLast} />}
                {half('right')}
              </div>
            );
          })}
        </div>
      )}

      {/* Unknown date section */}
      {undatedEvents.length > 0 && (
        <div className={cn('mt-8 pt-6', datedEvents.length > 0 && 'border-t border-dashed border-border')}>
          <div className="flex items-center gap-2 mb-4 text-muted-foreground">
            <Clock className="w-4 h-4" />
            <span className="text-sm font-medium">Unknown Date</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {undatedEvents.map(event => (
              <div
                key={event.id}
                id={`timeline-event-${event.id}`}
                className={cn(
                  'bg-card border border-border rounded-lg p-3 cursor-pointer',
                  'hover:shadow-md hover:border-primary/40 transition-all duration-150',
                  expandedId === event.id && 'border-primary/40',
                )}
                onClick={() => toggleExpand(event.id)}
              >
                <p className="font-semibold text-sm">{event.title}</p>
                <EventText text={event.description} />
                {isGm && event.is_shared === false && (
                  <Badge variant="outline" className="text-xs gap-1 mt-2 py-0">
                    <EyeOff className="w-3 h-3" />Not shared
                  </Badge>
                )}
                <EventControls event={event} rights={rightsOf(event)}
                  onEdit={onEdit} onDelete={onDelete} onShare={onShare} onHistory={onHistory} />
                {expandedId === event.id && (
                  <div className="mt-3 border-t border-border" onClick={e => e.stopPropagation()}>
                    <ExpandedEventDetail
                      event={event} scope={scope}
                      isGm={isGm} npcs={npcs} locations={locations} onNotesSaved={onNotesSaved}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Timeline landing (no eras yet) ────────────────────────────────────────────

function TimelineLanding({ onSetUp, isGm }) {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', abbreviation: '', is_current: true });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleCreate = async () => {
    if (!form.name.trim() || !form.abbreviation.trim()) return;
    setSaving(true);
    setError('');
    try {
      await onSetUp({ ...form, direction: 'ascending' });
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create era');
      setSaving(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto py-16 text-center space-y-6">
      <Clock className="w-14 h-14 mx-auto text-primary opacity-60" />
      <div>
        <h2 className="text-xl font-bold mb-2">No Timeline Yet</h2>
        <p className="text-sm text-muted-foreground">
          {isGm
            ? 'Set up a primary era to start placing events on your campaign\'s timeline.'
            : 'The GM hasn\'t set up a timeline for this campaign yet.'}
        </p>
      </div>
      {isGm && !showForm && (
        <Button onClick={() => setShowForm(true)}>Set Up Timeline</Button>
      )}
      {isGm && showForm && (
        <Card className="text-left">
          <CardHeader><CardTitle className="text-base">Create Primary Era</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Era name <span className="text-destructive">*</span></Label>
                <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="Age of Kings" />
              </div>
              <div className="space-y-1">
                <Label>Abbreviation <span className="text-destructive">*</span></Label>
                <Input value={form.abbreviation} onChange={e => setForm(f => ({ ...f, abbreviation: e.target.value }))}
                  placeholder="AK" />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input type="checkbox" id="landing-current"
                checked={form.is_current} onChange={e => setForm(f => ({ ...f, is_current: e.target.checked }))} />
              <label htmlFor="landing-current" className="text-sm">This is the current era</label>
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="outline" onClick={() => setShowForm(false)} disabled={saving}>Cancel</Button>
              <Button onClick={handleCreate}
                disabled={saving || !form.name.trim() || !form.abbreviation.trim()}>
                {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Create
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// ── Current date helpers ──────────────────────────────────────────────────────

function formatCurrentDate(calendar) {
  if (!calendar) return null;
  const { current_day, current_month_order, current_year, current_era_id, months, eras } = calendar;
  if (current_day == null && current_month_order == null && current_year == null) return null;

  const monthEntry = current_month_order != null
    ? months?.find(m => m.order_index === current_month_order)
    : null;
  const monthName = monthEntry ? (monthEntry.name || `Month ${current_month_order}`) : null;

  const parts = [];
  if (current_day != null || monthName) {
    parts.push(formatDayLabel(monthName, current_day) ?? '');
  }
  if (current_year != null) {
    const era = current_era_id != null ? eras?.find(e => e.id === current_era_id) : null;
    parts.push(`${current_year.toLocaleString()}${era ? ` ${era.abbreviation}` : ''}`);
  }
  return parts.filter(Boolean).join(', ');
}

function initDateDraft(cal) {
  return {
    era_id: cal?.current_era_id != null ? String(cal.current_era_id) : '__none__',
    year: cal?.current_year ?? '',
    month_order: cal?.current_month_order != null ? String(cal.current_month_order) : '__none__',
    day: cal?.current_day ?? '',
  };
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function TimelinePage() {
  const { scope, isWorld, isGm, name: scopeName } = useContentScope();
  const [searchParams] = useSearchParams();
  const focusId = Number(searchParams.get('event')) || null;

  const [calendar, setCalendar] = useState(null);
  const [events, setEvents] = useState([]);
  const [npcs, setNpcs] = useState([]);
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(''); // the page could not load
  const [actionError, setActionError] = useState(''); // an action was refused: said above the timeline, which stays

  const [playerView, setPlayerView] = useState(false);

  const [showEras, setShowEras] = useState(true);
  const [showAddEra, setShowAddEra] = useState(false);
  const [showAddEvent, setShowAddEvent] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  // The event whose History dialog is open
  const [historyEvent, setHistoryEvent] = useState(null);
  // The piece whose "Shared with" dialog is open: {contentType, contentId, label, title}
  const [sharing, setSharing] = useState(null);

  const [dateDraft, setDateDraft] = useState(initDateDraft(null));
  const [dateSaving, setDateSaving] = useState(false);
  const [dateError, setDateError] = useState('');

  const eras = calendar?.eras ?? [];

  // Era sort: 'chronological' or 'manual', persisted per campaign
  const sortKey = `timeline-era-sort-${scopeKey(scope)}`;
  const orderKey = `timeline-era-order-${scopeKey(scope)}`;
  const [eraSort, setEraSort] = useState(() => localStorage.getItem(sortKey) || 'chronological');
  const [manualEraOrder, setManualEraOrder] = useState(() => {
    try { return JSON.parse(localStorage.getItem(orderKey)) || []; } catch { return []; }
  });

  // Sync manual order when eras change (add new, remove deleted)
  useEffect(() => {
    if (eras.length === 0) return;
    setManualEraOrder(prev => {
      const valid = prev.filter(id => eras.some(e => e.id === id));
      const added = eras.filter(e => !valid.includes(e.id)).map(e => e.id);
      const updated = [...valid, ...added];
      localStorage.setItem(orderKey, JSON.stringify(updated));
      return updated;
    });
  }, [eras.map(e => e.id).join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSetEraSort = (mode) => {
    setEraSort(mode);
    localStorage.setItem(sortKey, mode);
  };

  const handleMoveEra = (eraId, direction) => {
    setManualEraOrder(prev => {
      const idx = prev.indexOf(eraId);
      if (idx === -1) return prev;
      const next = [...prev];
      const swap = direction === 'up' ? idx - 1 : idx + 1;
      if (swap < 0 || swap >= next.length) return prev;
      [next[idx], next[swap]] = [next[swap], next[idx]];
      localStorage.setItem(orderKey, JSON.stringify(next));
      return next;
    });
  };

  const sortedEras = [...eras].sort((a, b) => {
    if (eraSort === 'chronological') {
      const aAbs = a.era_start_absolute ?? -Infinity;
      const bAbs = b.era_start_absolute ?? -Infinity;
      return aAbs - bAbs;
    }
    const ai = manualEraOrder.indexOf(a.id);
    const bi = manualEraOrder.indexOf(b.id);
    return (ai === -1 ? 9999 : ai) - (bi === -1 ? 9999 : bi);
  });

  // In player view the GM sees only what is shared with someone (a real player's list is already filtered by the
  // server, and carries no is_shared marker)
  const effectiveIsGm = isGm && !playerView;
  const displayEvents = effectiveIsGm ? events : events.filter(e => e.is_shared !== false).map(asPlayersSee);
  const visibleEras = effectiveIsGm ? sortedEras : sortedEras.filter(e => e.is_shared !== false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cal, evts, npcList, locList] = await Promise.all([
        settingsService.getCalendar(scope).catch(err => {
          if (err.response?.status === 404) return null;
          throw err;
        }),
        settingsService.getEvents(scope).catch(() => []),
        npcService.getNpcs(scope).catch(() => null),
        locationService.getLocations(scope).catch(() => null),
      ]);
      setCalendar(cal);
      setDateDraft(initDateDraft(cal));
      setEvents(evts);
      setNpcs(npcList);
      setLocations(locList);
    } catch {
      setError('Failed to load timeline');
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => { load(); }, [load]);

  const handleCreateEra = async (data) => {
    await settingsService.createEra(scope, data);
    await load();
  };

  const handleUpdateEra = async (eraId, data) => {
    await settingsService.updateEra(scope, eraId, data);
    await load();
  };

  const handleDeleteEra = async (eraId) => {
    await settingsService.deleteEra(scope, eraId);
    await load();
  };

  const shareEra = (era) => setSharing({ contentType: 'era', contentId: era.id, label: 'this era', title: era.name });
  const shareEvent = (event) => setSharing({
    contentType: 'timeline_event', contentId: event.id, label: 'this event', title: event.title,
  });
  // Which parts of an event are shared may have changed: take the markers from the server when the dialog closes.
  const closeSharing = async () => {
    const { contentType } = sharing;
    setSharing(null);
    if (contentType !== 'timeline_event') return;
    try {
      setEvents(await settingsService.getEvents(scope));
    } catch {
      setActionError('Failed to refresh the events: reload the page to see what is shared');
    }
  };
  // Keep the GM's Shared / Not shared markers in step with the dialog
  const handleSharedChange = (isShared) => {
    const { contentType, contentId } = sharing;
    if (contentType === 'era') {
      setCalendar(cal => ({
        ...cal, eras: cal.eras.map(e => (e.id === contentId ? { ...e, is_shared: isShared } : e)),
      }));
      setEvents(prev => prev.map(ev => ({
        ...ev, era_dates: (ev.era_dates || []).map(d => (d.era_id === contentId ? { ...d, is_shared: isShared } : d)),
      })));
    } else {
      setEvents(prev => prev.map(e => (e.id === contentId ? { ...e, is_shared: isShared } : e)));
    }
  };

  const handleCreateEvent = async (data) => {
    await settingsService.createEvent(scope, data);
    await load();
  };

  const handleUpdateEvent = async (eventId, data) => {
    await settingsService.updateEvent(scope, eventId, data);
    await load();
  };

  // Notes saved on the open card: keep the page's copy in step, or the edit dialog would save the old ones back.
  const handleNotesSaved = (eventId, notes) => {
    setEvents(prev => prev.map(e => (e.id === eventId ? { ...e, gm_notes: notes } : e)));
  };

  // The new order of the events of one date: shown at once, put back as the server has it when it is refused.
  const handleReorder = async (ids) => {
    setActionError('');
    setEvents(prev => {
      const byId = new Map(prev.map(e => [e.id, e]));
      const next = [...ids];
      return prev.map(e => (ids.includes(e.id) ? byId.get(next.shift()) : e));
    });
    try {
      await settingsService.reorderEvents(scope, ids);
    } catch (err) {
      await load();
      setActionError(err.response?.data?.detail || 'Failed to change the order');
    }
  };

  const handleDeleteEvent = async (event) => {
    // A player deletes only an event they made that nobody else has changed (the server decides: can_delete).
    if (!isGm && !window.confirm(`Delete "${event.title}"? This removes the event entirely.`)) return;
    setActionError('');
    try {
      await settingsService.deleteEvent(scope, event.id);
      setEvents(prev => prev.filter(e => e.id !== event.id));
    } catch (err) {
      setActionError(err.response?.data?.detail || 'Failed to delete the event');
    }
  };

  // The GM (outside player view) may do everything; a GM previewing player view nothing; a player what the server
  // says of each event.
  const rightsOf = (event) => {
    if (effectiveIsGm) return { edit: true, del: true, share: true, history: true };
    if (isGm) return NO_RIGHTS;
    return { edit: !!event.can_edit, del: !!event.can_delete, share: false, history: !!event.can_edit };
  };

  // Linked from a sheet or an NPC: bring that event into view once the timeline has loaded.
  useEffect(() => {
    if (!loading && focusId) document.getElementById(`timeline-event-${focusId}`)?.scrollIntoView?.({ block: 'center' });
  }, [loading, focusId]);


  const handleSaveDate = async () => {
    setDateSaving(true);
    setDateError('');
    try {
      const payload = {
        current_era_id: dateDraft.era_id !== '__none__' ? Number(dateDraft.era_id) : null,
        current_year: dateDraft.year !== '' ? Number(String(dateDraft.year).replace(/,/g, '')) : null,
        current_month_order: dateDraft.month_order !== '__none__' ? Number(dateDraft.month_order) : null,
        current_day: dateDraft.day !== '' ? Number(dateDraft.day) : null,
      };
      const cal = await settingsService.updateCalendar(scope, payload);
      setCalendar(cal);
      setDateDraft(initDateDraft(cal));
    } catch (err) {
      setDateError(err.response?.data?.detail || 'Failed to save date');
    } finally {
      setDateSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error) {
    return <div className="p-6 text-sm text-destructive">{error}</div>;
  }

  // No calendar or no eras → landing
  // A player whose GM shared events but no era still gets their events (undated), not "no timeline yet".
  if (!calendar || (eras.length === 0 && (isGm || events.length === 0))) {
    return (
      <div className="p-6">
        <TimelineLanding
          isGm={isGm}
          onSetUp={async (data) => {
            if (!calendar) await settingsService.createCalendar(scope, { name: 'Campaign Calendar' });
            await handleCreateEra(data);
          }}
        />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-4xl mx-auto">
      {/* Page header */}
      <div className="flex items-center justify-between mb-6 gap-2 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <Clock className="w-6 h-6" />
            <h1 className="text-2xl font-bold">Timeline</h1>
            <span className="text-sm text-muted-foreground">{scopeName}</span>
          </div>
          {playerView && (
            <p className="text-xs text-muted-foreground mt-1 ml-8">Showing player view</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {isGm && (
            <Button
              variant={playerView ? 'default' : 'outline'}
              size="sm"
              onClick={() => setPlayerView(v => !v)}
            >
              <Users className="w-4 h-4 mr-1" />Player View
            </Button>
          )}
          {effectiveIsGm && (
            <Button size="sm" onClick={() => setShowAddEvent(true)}>
              <Plus className="w-4 h-4 mr-1" />New Event
            </Button>
          )}
        </div>
      </div>

      {/* Eras section */}
      {eras.length > 0 && <Card className="mb-6">
        <CardHeader
          className="py-3 cursor-pointer select-none"
          onClick={() => setShowEras(o => !o)}
        >
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-medium">
              Eras ({visibleEras.length})
            </CardTitle>
            <div className="flex items-center gap-2">
              {effectiveIsGm && (
                <>
                  <Button
                    size="sm" variant="ghost" className="h-7 px-2 text-xs"
                    onClick={e => {
                      e.stopPropagation();
                      handleSetEraSort(eraSort === 'chronological' ? 'manual' : 'chronological');
                    }}
                    title={eraSort === 'chronological' ? 'Switch to manual order' : 'Switch to chronological order'}
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 mr-1" />
                    {eraSort === 'chronological' ? 'Chronological' : 'Manual'}
                  </Button>
                  <Button
                    size="sm" variant="ghost" className="h-7 px-2 text-xs"
                    onClick={e => { e.stopPropagation(); setShowAddEra(true); }}
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />Add Era
                  </Button>
                </>
              )}
              {showEras
                ? <ChevronDown className="w-4 h-4 text-muted-foreground" />
                : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
            </div>
          </div>
        </CardHeader>
        {showEras && (
          <CardContent className="pt-0 pb-3 space-y-2">
            {visibleEras.map((era, i) => (
              <EraManagementRow
                key={era.id}
                era={era}
                isGm={effectiveIsGm}
                eraSort={eraSort}
                isFirst={i === 0}
                isLast={i === visibleEras.length - 1}
                onMoveUp={() => handleMoveEra(era.id, 'up')}
                onMoveDown={() => handleMoveEra(era.id, 'down')}
                onUpdate={handleUpdateEra}
                onDelete={handleDeleteEra}
                onShare={shareEra}
              />
            ))}
          </CardContent>
        )}
      </Card>}

      {actionError && <p role="alert" className="mt-4 text-sm text-destructive">{actionError}</p>}

      {/* Visual timeline */}
      <VisualTimeline
        events={displayEvents}
        eras={visibleEras}
        calendarMonths={calendar?.months ?? []}
        scope={scope}
        isGm={effectiveIsGm}
        rightsOf={rightsOf}
        focusId={focusId}
        npcs={npcs}
        locations={locations}
        onEdit={setEditingEvent}
        onHistory={setHistoryEvent}
        onDelete={handleDeleteEvent}
        onShare={shareEvent}
        onNotesSaved={handleNotesSaved}
        onReorder={handleReorder}
      />

      {/* Current Date */}
      {calendar && (
        <Card className="mt-2">
          <CardHeader className="py-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <CalendarDays className="w-4 h-4" />
              Current Date
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 pb-4">
            {(() => {
              const dateDisplay = formatCurrentDate(calendar);
              const sortedMonths = [...(calendar.months || [])].sort((a, b) => a.order_index - b.order_index);
              return (
                <div className="space-y-4">
                  {isWorld ? (
                    <p className="text-sm text-muted-foreground">
                      A world has no current date — each campaign keeps its own &quot;today&quot; on this calendar.
                      Set it from inside a campaign.
                    </p>
                  ) : dateDisplay ? (
                    <p className="text-xl font-semibold tracking-tight">{dateDisplay}</p>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No current date set.
                      {effectiveIsGm && ' Use the form below to set it.'}
                    </p>
                  )}

                  {effectiveIsGm && !isWorld && (
                    <div className={cn(dateDisplay && 'border-t pt-4', 'space-y-3')}>
                      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                        {dateDisplay ? 'Advance Date' : 'Set Date'}
                      </p>
                      {dateError && <p className="text-sm text-destructive">{dateError}</p>}
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div className="space-y-1">
                          <Label className="text-xs">Era</Label>
                          <Select value={dateDraft.era_id} onValueChange={v => setDateDraft(d => ({ ...d, era_id: v }))}>
                            <SelectTrigger className="h-8 text-sm">
                              <SelectValue placeholder="None" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__none__">— None —</SelectItem>
                              {(calendar.eras || []).map(era => (
                                <SelectItem key={era.id} value={String(era.id)}>{era.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Year</Label>
                          <Input
                            type="text" inputMode="numeric" className="h-8 text-sm"
                            value={dateDraft.year}
                            onChange={e => setDateDraft(d => ({ ...d, year: e.target.value.replace(/,/g, '') }))}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Month</Label>
                          <Select value={dateDraft.month_order} onValueChange={v => setDateDraft(d => ({ ...d, month_order: v }))}>
                            <SelectTrigger className="h-8 text-sm">
                              <SelectValue placeholder="None" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__none__">— None —</SelectItem>
                              {sortedMonths.map(m => (
                                <SelectItem key={m.id} value={String(m.order_index)}>
                                  {m.name || `Month ${m.order_index}`}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Day</Label>
                          <Input
                            type="number" className="h-8 text-sm"
                            min={1} max={calendar.days_per_month}
                            value={dateDraft.day}
                            onChange={e => setDateDraft(d => ({ ...d, day: e.target.value }))}
                          />
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <Button size="sm" onClick={handleSaveDate} disabled={dateSaving}>
                          {dateSaving && <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />}
                          Save Date
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </CardContent>
        </Card>
      )}

      {/* Dialogs */}
      {showAddEra && (
        <AddEraDialog
          open={showAddEra}
          onClose={() => setShowAddEra(false)}
          eras={sortedEras}
          onSave={handleCreateEra}
        />
      )}

      {showAddEvent && (
        <EventFormDialog
          open={showAddEvent}
          onClose={() => setShowAddEvent(false)}
          eras={sortedEras}
          months={calendar?.months}
          onSave={handleCreateEvent}
        />
      )}

      {sharing && (
        <Dialog open onOpenChange={open => { if (!open) closeSharing(); }}>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>Sharing — {sharing.title}</DialogTitle></DialogHeader>
            <RevealControl
              worldId={calendar.world_id}
              contentType={sharing.contentType}
              contentId={sharing.contentId}
              label={sharing.label}
              onSharedChange={handleSharedChange}
            />
          </DialogContent>
        </Dialog>
      )}

      {historyEvent && (
        <Dialog open onOpenChange={open => { if (!open) setHistoryEvent(null); }}>
          <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
            <DialogHeader><DialogTitle>History — {historyEvent.title}</DialogTitle></DialogHeader>
            <RevisionHistory
              worldId={calendar.world_id}
              contentType="timeline_event"
              contentId={historyEvent.id}
              isGm={effectiveIsGm}
              formatField={(key, value) => (key === 'era_id' || key === 'end_era_id'
                ? eras.find(e => e.id === value)?.name : undefined)}
              onRestored={load}
            />
          </DialogContent>
        </Dialog>
      )}

      {editingEvent && (
        <EventFormDialog
          open={!!editingEvent}
          onClose={() => setEditingEvent(null)}
          eras={sortedEras}
          months={calendar?.months}
          event={editingEvent}
          editableFields={isGm ? null : (editingEvent.editable_fields ?? [])}
          onSave={(data) => handleUpdateEvent(editingEvent.id, data)}
        />
      )}
    </div>
  );
}
