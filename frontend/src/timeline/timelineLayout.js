// Where each event sits on the visual timeline (Robert, 2026-12-21). Events normally alternate left / right. An event
// with an end date HOLDS its side: a bar runs down from its card to an "ends" row, and what happens meanwhile goes on
// the other side. One with nothing inside it gets the same bar, with its "ends" row straight after the card.
//
// Several events of exactly the same date share ONE dot (a pill with the date) and sit side by side: first the ones of
// a moment, in a box across the line, then the long ones either side of the line, so their bars run down unbroken.

const OPPOSITE = { left: 'right', right: 'left' };

/** When the event ends — {year (absolute), month, day}, null for "not known" — or null when it has no usable end. */
export function spanEnd(event, eras = []) {
  const { absolute_year: start, year } = event;
  const hasEnd = event.end_absolute_year != null || event.end_year != null
    || event.end_month_order != null || event.end_day != null;
  if (!hasEnd || start == null) return null;

  let endYear = event.end_absolute_year;
  if (endYear == null && event.end_year == null) endYear = start;
  if (endYear == null) {
    // An end year typed without an era is a year of the start's era (the card reads it that way too)
    const era = eras.find(e => e.id === event.era_id);
    if (!era || year == null) return null;
    endYear = start + (event.end_year - year) * (era.direction === 'descending' ? -1 : 1);
  }
  return {
    year: endYear,
    month: event.end_month_order ?? (endYear === start ? event.month_order ?? null : null),
    day: event.end_day ?? null,
  };
}

/** Does `event` start no later than `end`? What is not known (no month, no day) counts as "during". */
export function startsBy(event, end) {
  if (event.absolute_year !== end.year) return event.absolute_year < end.year;
  if (event.date_qualifier === 'after') return false;
  const month = event.month_order ?? null;
  if (month !== end.month) return month == null || end.month == null || month < end.month;
  return event.day == null || end.day == null || event.day <= end.day;
}

const compareEnds = (a, b) => (a.year - b.year)
  || ((a.month ?? Infinity) === (b.month ?? Infinity) ? 0 : (a.month ?? Infinity) - (b.month ?? Infinity))
  || ((a.day ?? Infinity) === (b.day ?? Infinity) ? 0 : (a.day ?? Infinity) - (b.day ?? Infinity));

/** Where one era gives way to another: [{ year, begins: [era], ends: [era] }] in order; `year` is the first after it. */
export function eraBoundaries(eras) {
  const byYear = new Map();
  const at = (year) => {
    if (!byYear.has(year)) byYear.set(year, { year, begins: [], ends: [] });
    return byYear.get(year);
  };
  eras.forEach(era => {
    if (era.era_start_absolute != null) at(era.era_start_absolute).begins.push(era);
    if (era.era_end_absolute != null) at(era.era_end_absolute + 1).ends.push(era);
  });
  return [...byYear.values()].sort((a, b) => a.year - b.year);
}

// Put an era break before the first row on its far side. Only crossings the timeline actually makes: one before the
// first row or after the last is not shown.
function withEraBreaks(rows, eras) {
  const waiting = eraBoundaries(eras);
  const result = [];
  rows.forEach(({ year, ...row }, i) => {
    while (waiting.length && waiting[0].year <= year) {
      const { begins, ends } = waiting.shift();
      if (i > 0) {
        result.push({
          type: 'era', begins, ends,
          bars: row.bars.filter(b => b.part !== 'start').map(b => ({ ...b, part: 'through' })),
        });
      }
    }
    result.push(row);
  });
  return result;
}

// The fields of an event's three shareable sections (the backend's registry, gm/worlds/visibility.py)
const SECTION_FIELDS = {
  description: ['description'],
  start: ['era_id', 'year', 'month_order', 'day', 'absolute_year'],
  end: ['end_era_id', 'end_year', 'end_month_order', 'end_day', 'end_absolute_year', 'end_description'],
};

/** For the GM's player view: the event with only the sections that are shared with someone, as the server cuts it. */
export function asPlayersSee(event) {
  const shared = event.shared_sections;
  if (!shared) return event;
  const seen = { ...event };
  Object.entries(SECTION_FIELDS).forEach(([section, fields]) => {
    if (!shared.includes(section)) fields.forEach(f => { seen[f] = null; });
  });
  if (!shared.includes('start')) Object.assign(seen, { date_qualifier: 'on', era_dates: [] });
  return seen;
}

/**
 * The events to place on the line, in order. One whose beginning is not known (or not shared) but whose end is stands
 * at its END, as a moment: a copy marked `endOnly`, dated and described by its end. Undated events are left out.
 */
export function placeableEvents(events, eras = [], months = []) {
  const placed = events.filter(e => e.absolute_year != null);
  events.filter(e => e.absolute_year == null && e.end_absolute_year != null).forEach(e => {
    const era = eras.find(x => x.id === e.end_era_id);
    const month = months.find(m => m.order_index === e.end_month_order);
    const at = {
      ...e, endOnly: true, date_qualifier: 'on',
      absolute_year: e.end_absolute_year, month_order: e.end_month_order ?? null, day: e.end_day ?? null,
      era_dates: era ? [{
        era_id: era.id, era_name: era.name, abbreviation: era.abbreviation, year: e.end_year, day: e.end_day ?? null,
        month_name: e.end_month_order != null ? (month?.name || `Month ${e.end_month_order}`) : null,
      }] : [],
      description: [e.description, e.end_description].filter(Boolean).join('\n\n') || null,
      end_era_id: null, end_year: null, end_month_order: null, end_day: null, end_absolute_year: null, end_description: null,
    };
    const next = placed.findIndex(p => !startsBy(p, { year: at.absolute_year, month: at.month_order, day: at.day }));
    placed.splice(next === -1 ? placed.length : next, 0, at);
  });
  return placed;
}

/** Events of exactly the same date together, in order: [[event, …], …]. `events` are in the server's order. */
export function groupByDate(events) {
  const groups = new Map();
  events.forEach(e => {
    const key = [e.absolute_year, e.date_qualifier ?? 'on', e.month_order ?? '', e.day ?? ''].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  });
  return [...groups.values()];
}

/**
 * The rows of the timeline, top to bottom. `events` are dated and in the server's order.
 *   { type: 'event', event, side, indent, bars }
 *   { type: 'end', event, side, indent, bars }
 *   … of a shared date: { type: 'date', event, bars }, then { type: 'moments', events, bars, lastOfDate }, then 'event'
 *   rows with { sameDate: true, lastOfDate, also }: `also` is a second long event on the other side of the line
 *   { type: 'era', begins, ends, bars }              an era break, between two rows on either side of it
 * `bars`: the long events running through the row — { event, side, lane, thin, part: 'start' | 'through' | 'end' }.
 * `indent`: how many lanes a card (or label) on that side must clear.
 * `oneSide` (a phone): every event on the right of the line, the line at the left edge; long events still hold their
 * lane, so what happens meanwhile moves one lane further right. Never an `also` row.
 */
export function layoutTimeline(events, eras = [], { oneSide = false } = {}) {
  const rows = [];
  let active = []; // the running long events, oldest first
  let side = 'right';

  const lanes = (s) => Math.max(0, ...active.filter(b => b.side === s).map(b => b.lane + 1));
  const bar = ({ event, side: s, lane, thin }, part) => ({ event, side: s, lane, thin, part });
  const close = (finished) => {
    // Earliest end first; of two that end together, the one that started later closes first
    const order = [...finished].reverse().sort((a, b) => compareEnds(a.end, b.end));
    order.forEach(done => {
      rows.push({
        type: 'end', year: done.end.year, event: done.event, side: done.side, indent: done.lane, // in line with its own card
        bars: active.map(b => bar(b, b === done ? 'end' : 'through')),
      });
      active = active.filter(b => b !== done);
    });
  };

  const through = () => active.map(b => bar(b, 'through'));
  // `opensRow`: the first of a row of same-date events, which read left to right (the GM's arrows rely on it)
  const pickSide = (opensRow) => {
    if (oneSide) return 'right';
    if (active.length === 0) return opensRow ? 'left' : OPPOSITE[side];
    // The freer side; when both are held equally, beside the long event that started last
    const left = active.filter(b => b.side === 'left').length;
    const right = active.length - left;
    if (left === right) return opensRow ? 'left' : active[active.length - 1].side;
    return left < right ? 'left' : 'right';
  };
  // Place an event: { event, side, indent }, holding its side from here on when it is a long one
  const place = (event, end, thin, opensRow = false) => {
    side = pickSide(opensRow);
    const placed = { event, side, indent: lanes(side) };
    if (end) active = [...active, { event, end, side, lane: placed.indent, thin }];
    return placed;
  };
  const barsWithStarts = (before, started) => [
    ...before, ...active.filter(b => started.includes(b.event)).map(b => bar(b, 'start')),
  ];

  groupByDate(events).forEach(group => {
    const [first] = group;
    const year = first.absolute_year;
    close(active.filter(b => !startsBy(first, b.end)));
    const thin = active.length > 0;

    if (group.length === 1) {
      const before = through();
      const placed = place(first, spanEnd(first, eras), thin);
      rows.push({ type: 'event', year, ...placed, bars: barsWithStarts(before, [first]) });
      return;
    }

    const long = group.filter(e => spanEnd(e, eras));
    const moments = group.filter(e => !long.includes(e));
    rows.push({ type: 'date', year, event: first, bars: through() });
    if (moments.length > 0) {
      rows.push({ type: 'moments', year, events: moments, bars: through(), lastOfDate: long.length === 0 });
    }
    let waiting = null; // the row still open for a second long event on its other side
    long.forEach((event, i) => {
      const before = through();
      const placed = place(event, spanEnd(event, eras), thin, !waiting);
      const lastOfDate = i === long.length - 1;
      if (waiting && placed.side !== waiting.side) {
        Object.assign(waiting, { also: placed, lastOfDate, bars: barsWithStarts(waiting.before, [waiting.event, event]) });
        waiting = null;
      } else {
        waiting = { type: 'event', year, ...placed, sameDate: true, lastOfDate, before, bars: barsWithStarts(before, [event]) };
        rows.push(waiting);
      }
    });
  });
  close(active);
  return withEraBreaks(rows, eras);
}
